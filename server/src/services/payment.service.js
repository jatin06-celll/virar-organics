import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { stripe } from '../config/stripe.js';
import { AppError } from '../utils/AppError.js';
import { cancelOrder } from './order.service.js';

const uuidSchema = z.string().uuid();

export async function createCheckoutSessionForOrder(order) {
  const minExpirySeconds = Math.floor(Date.now() / 1000) + Math.max(30, env.ORDER_EXPIRY_MINUTES) * 60;
  const orderExpirySeconds = order.expiresAt
    ? Math.floor(new Date(order.expiresAt).getTime() / 1000)
    : minExpirySeconds;
  const expiresAt = Math.max(minExpirySeconds, orderExpirySeconds);

  const lineItems = order.items.map((item) => ({
    price_data: {
      currency: 'inr',
      unit_amount: item.pricePaise,
      product_data: {
        name: item.name,
      },
    },
    quantity: item.qty,
  }));

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: order.id,
      metadata: { orderId: order.id },
      line_items: lineItems,
      success_url: `${env.CLIENT_URL}/order-success/${order.id}`,
      cancel_url: `${env.CLIENT_URL}/orders/${order.id}`,
      expires_at: expiresAt,
    });

    await prisma.order.update({
      where: { id: order.id },
      data: { stripeSessionId: session.id },
    });

    return { url: session.url, sessionId: session.id };
  } catch (err) {
    console.error('[Stripe] Failed to create Checkout Session:', err?.message || err);
    throw new AppError(502, 'Payment provider unavailable', 'PAYMENT_PROVIDER_ERROR');
  }
}

export async function retryOrderPayment(userId, orderId) {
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

  if (order.paymentMethod !== 'ONLINE' || order.status !== 'PENDING') {
    throw new AppError(409, 'Order is not eligible for online payment', 'INVALID_TRANSITION');
  }

  if (order.expiresAt && order.expiresAt <= new Date()) {
    throw new AppError(409, 'Order payment window has expired', 'ORDER_EXPIRED');
  }

  if (order.stripeSessionId) {
    try {
      const existingSession = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
      if (existingSession?.status === 'open' && existingSession?.url) {
        return { checkout: { url: existingSession.url } };
      }
    } catch (err) {
      console.warn('[Stripe] Could not retrieve existing session, creating a new one:', err?.message || err);
    }
  }

  const session = await createCheckoutSessionForOrder(order);
  return { checkout: { url: session.url } };
}

/**
 * Single idempotent function that marks an order PAID.
 * Safe against duplicate webhooks, out-of-order deliveries, amount mismatches,
 * and late payments arriving after order cancellation/expiry.
 */
export async function markOrderPaid(tx, { stripeSessionId, paymentIntentId, amountTotalPaise }) {
  const order = await tx.order.findUnique({
    where: { stripeSessionId },
    include: { items: true },
  });

  if (!order) {
    console.warn(`[Stripe] Ignoring webhook for unknown stripeSessionId=${stripeSessionId}`);
    return { result: 'ignored' };
  }

  if (amountTotalPaise !== order.totalPaise) {
    console.error(
      `[Stripe] AMOUNT MISMATCH for order ${order.id}: expected ${order.totalPaise} paise, got ${amountTotalPaise} paise`
    );
    await tx.order.update({
      where: { id: order.id },
      data: { refundRequired: true },
    });
    return { result: 'amount_mismatch' };
  }

  const claimed = await tx.order.updateMany({
    where: { stripeSessionId, status: 'PENDING' },
    data: {
      status: 'PAID',
      stripePaymentIntentId: paymentIntentId || null,
      paidAt: new Date(),
    },
  });

  if (claimed.count === 1) {
    return { result: 'marked_paid' };
  }

  const reloaded = await tx.order.findUnique({
    where: { id: order.id },
    include: { items: true },
  });

  if (['PAID', 'SHIPPED', 'DELIVERED'].includes(reloaded.status)) {
    return { result: 'already_processed' };
  }

  if (reloaded.status === 'CANCELLED') {
    // Payment succeeded after expiry/cancel: try to re-reserve stock inside a savepoint
    // so a partial failure rolls back cleanly without aborting the outer transaction.
    const sortedItems = [...reloaded.items].sort((a, b) => a.productId.localeCompare(b.productId));

    await tx.$executeRawUnsafe('SAVEPOINT re_reserve');
    let allReserved = true;

    for (const item of sortedItems) {
      const res = await tx.product.updateMany({
        where: {
          id: item.productId,
          isActive: true,
          stock: { gte: item.qty },
        },
        data: {
          stock: { decrement: item.qty },
        },
      });
      if (res.count === 0) {
        allReserved = false;
        break;
      }
    }

    if (!allReserved) {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT re_reserve');
      await tx.order.update({
        where: { id: reloaded.id },
        data: {
          refundRequired: true,
          ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
        },
      });
      return { result: 'paid_but_out_of_stock' };
    }

    await tx.$executeRawUnsafe('RELEASE SAVEPOINT re_reserve');
    await tx.order.update({
      where: { id: reloaded.id },
      data: {
        status: 'PAID',
        stockReturned: false,
        cancelledAt: null,
        stripePaymentIntentId: paymentIntentId || null,
        paidAt: new Date(),
      },
    });
    return { result: 'marked_paid' };
  }

  return { result: 'ignored' };
}

export async function getActiveCheckoutForReplay(order) {
  if (order.paymentMethod !== 'ONLINE' || order.status !== 'PENDING') {
    return null;
  }
  if (order.expiresAt && order.expiresAt <= new Date()) {
    return null;
  }
  if (!order.stripeSessionId) {
    return null;
  }
  try {
    const session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
    if (session?.status === 'open' && session?.url) {
      return { url: session.url };
    }
  } catch {
    return null;
  }
  return null;
}

export async function cancelOnlineOrderOnStripeFailure(orderId) {
  await cancelOrder(orderId, { reason: 'payment_provider_error' });
}
