import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const uuidSchema = z.string().uuid();

class OutOfStockRollbackError extends Error {
  constructor(shortItems) {
    super('Out of stock');
    this.shortItems = shortItems;
  }
}

export function formatOrder(order, { includeCustomer = false } = {}) {
  const address = {
    fullName: order.addrFullName,
    phone: order.addrPhone,
    line1: order.addrLine1,
    ...(order.addrLine2 ? { line2: order.addrLine2 } : {}),
    city: order.addrCity,
    state: order.addrState,
    pincode: order.addrPincode,
  };

  const formatted = {
    id: order.id,
    status: order.status,
    paymentMethod: order.paymentMethod,
    totalPaise: order.totalPaise,
    address,
    items: (order.items || []).map((item) => ({
      productId: item.productId,
      name: item.name,
      pricePaise: item.pricePaise,
      qty: item.qty,
    })),
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    expiresAt: order.expiresAt ? order.expiresAt.toISOString() : null,
    refundRequired: order.refundRequired,
  };

  if (includeCustomer && order.user) {
    formatted.customer = {
      id: order.user.id,
      name: order.user.name,
      email: order.user.email,
    };
  }

  return formatted;
}

function mergeOrderItems(items) {
  const qtyByProductId = new Map();
  for (const item of items) {
    const prev = qtyByProductId.get(item.productId) || 0;
    qtyByProductId.set(item.productId, prev + item.qty);
  }

  // Sort by productId so every transaction acquires product row locks in the same
  // deterministic order, preventing deadlocks between overlapping carts.
  return [...qtyByProductId.entries()]
    .map(([productId, qty]) => ({ productId, qty }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

export async function createOrder(userId, input, idempotencyKey = null) {
  const normalizedKey = idempotencyKey ? idempotencyKey.trim() : null;

  if (normalizedKey) {
    const existing = await prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: normalizedKey } },
      include: { items: true },
    });
    if (existing) {
      return { order: formatOrder(existing), created: false };
    }
  }

  const mergedItems = mergeOrderItems(input.items);

  try {
    const order = await prisma.$transaction(
      async (tx) => {
        const shortItems = [];

        for (const item of mergedItems) {
          // Single atomic conditional update: only succeeds if product is active and stock >= qty.
          const updated = await tx.product.updateMany({
            where: {
              id: item.productId,
              isActive: true,
              stock: { gte: item.qty },
            },
            data: {
              stock: { decrement: item.qty },
            },
          });

          if (updated.count === 0) {
            shortItems.push({ productId: item.productId, requested: item.qty });
          }
        }

        if (shortItems.length > 0) {
          throw new OutOfStockRollbackError(shortItems);
        }

        // Read authoritative names and prices from the DB inside the same transaction.
        const products = await tx.product.findMany({
          where: { id: { in: mergedItems.map((i) => i.productId) } },
          select: { id: true, name: true, pricePaise: true },
        });
        const productById = new Map(products.map((p) => [p.id, p]));

        let totalPaise = 0;
        const orderItemsData = mergedItems.map((item) => {
          const product = productById.get(item.productId);
          totalPaise += product.pricePaise * item.qty;
          return {
            productId: product.id,
            name: product.name,
            pricePaise: product.pricePaise,
            qty: item.qty,
          };
        });

        const expiresAt =
          input.paymentMethod === 'ONLINE'
            ? new Date(Date.now() + env.ORDER_EXPIRY_MINUTES * 60_000)
            : null;

        return tx.order.create({
          data: {
            userId,
            status: 'PENDING',
            paymentMethod: input.paymentMethod,
            totalPaise,
            addrFullName: input.address.fullName,
            addrPhone: input.address.phone,
            addrLine1: input.address.line1,
            addrLine2: input.address.line2 || null,
            addrCity: input.address.city,
            addrState: input.address.state,
            addrPincode: input.address.pincode,
            idempotencyKey: normalizedKey,
            expiresAt,
            items: {
              create: orderItemsData,
            },
          },
          include: { items: true },
        });
      },
      { timeout: 15000 }
    );

    return { order: formatOrder(order), created: true };
  } catch (err) {
    if (err instanceof OutOfStockRollbackError) {
      // Read current stock AFTER rollback so the caller sees true available quantities.
      const products = await prisma.product.findMany({
        where: { id: { in: err.shortItems.map((i) => i.productId) } },
        select: { id: true, name: true, stock: true, isActive: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));

      const items = err.shortItems.map((short) => {
        const p = byId.get(short.productId);
        return {
          productId: short.productId,
          name: p ? p.name : 'Unknown product',
          requested: short.requested,
          available: p && p.isActive ? p.stock : 0,
        };
      });

      throw new AppError(409, 'One or more items are out of stock', 'OUT_OF_STOCK', { items });
    }

    // Two concurrent requests with the same Idempotency-Key can race past the pre-check;
    // the unique constraint rolls back the loser's stock decrements and we return the winner.
    if (err?.code === 'P2002' && normalizedKey) {
      const existing = await prisma.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: normalizedKey } },
        include: { items: true },
      });
      if (existing) {
        return { order: formatOrder(existing), created: false };
      }
    }

    throw err;
  }
}

/**
 * Shared cancellation function used by customer cancel, admin cancel, and the expiry job.
 * Atomically transitions to CANCELLED and returns stock exactly once (guarded by stockReturned=false).
 */
export async function cancelOrder(orderId, { reason: _reason } = {}) {
  const order = await prisma.$transaction(
    async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          stockReturned: false,
          status: { in: ['PENDING', 'PAID', 'SHIPPED'] },
        },
        data: {
          status: 'CANCELLED',
          stockReturned: true,
          cancelledAt: new Date(),
        },
      });

      if (updated.count === 1) {
        // Mark refundRequired if the order had already been paid online.
        await tx.order.updateMany({
          where: {
            id: orderId,
            paymentMethod: 'ONLINE',
            paidAt: { not: null },
          },
          data: { refundRequired: true },
        });

        const items = await tx.orderItem.findMany({
          where: { orderId },
          orderBy: { productId: 'asc' },
          select: { productId: true, qty: true },
        });

        for (const item of items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.qty } },
          });
        }
      }

      return tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
    },
    { timeout: 15000 }
  );

  if (!order) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  return formatOrder(order);
}

export async function listMyOrders(userId, { page, pageSize }) {
  const where = { userId };
  const skip = (page - 1) * pageSize;

  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: rows.map((o) => formatOrder(o)),
    page,
    pageSize,
    total,
  };
}

export async function getMyOrderById(userId, orderId) {
  if (!uuidSchema.safeParse(orderId).success) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: { items: true },
  });

  if (!order) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  return { order: formatOrder(order) };
}

export async function cancelMyOrder(userId, orderId) {
  if (!uuidSchema.safeParse(orderId).success) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  const existing = await prisma.order.findFirst({
    where: { id: orderId, userId },
    select: { id: true, status: true },
  });

  if (!existing) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  if (existing.status !== 'PENDING') {
    throw new AppError(409, 'Only PENDING orders can be cancelled', 'INVALID_TRANSITION');
  }

  const order = await cancelOrder(orderId, { reason: 'customer_cancel' });
  return { order };
}
