import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { formatProduct } from './catalog.service.js';
import { formatOrder, cancelOrder } from './order.service.js';
import { istDayRange, istMonthRange } from '../utils/istDate.js';

const uuidSchema = z.string().uuid();

function assertUuid(id, entity = 'Resource') {
  if (!uuidSchema.safeParse(id).success) {
    throw new AppError(404, `${entity} not found`, 'NOT_FOUND');
  }
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export async function listAdminProducts({ search, categoryId, page, pageSize }) {
  const where = {};
  if (categoryId) where.categoryId = categoryId;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }

  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { category: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    items: rows.map(formatProduct),
    page,
    pageSize,
    total,
  };
}

export async function createProduct(data) {
  const category = await prisma.category.findUnique({
    where: { id: data.categoryId },
    select: { id: true },
  });
  if (!category) {
    throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
      details: [{ field: 'categoryId', message: 'Category does not exist' }],
    });
  }

  const product = await prisma.product.create({
    data: {
      name: data.name,
      description: data.description,
      pricePaise: data.pricePaise,
      categoryId: data.categoryId,
      imageUrl: data.imageUrl,
      stock: data.stock,
    },
    include: { category: { select: { id: true, name: true } } },
  });

  return { product: formatProduct(product) };
}

export async function updateProduct(id, data) {
  assertUuid(id, 'Product');

  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new AppError(404, 'Product not found', 'NOT_FOUND');
  }

  if (data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: data.categoryId },
      select: { id: true },
    });
    if (!category) {
      throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
        details: [{ field: 'categoryId', message: 'Category does not exist' }],
      });
    }
  }

  const product = await prisma.product.update({
    where: { id },
    data,
    include: { category: { select: { id: true, name: true } } },
  });

  return { product: formatProduct(product) };
}

export async function adjustProductStock(id, delta) {
  assertUuid(id, 'Product');

  // Single atomic parameterised SQL update prevents race conditions and negative stock.
  const affected = await prisma.$executeRaw`
    UPDATE "Product"
    SET stock = stock + ${delta}, "updatedAt" = NOW()
    WHERE id = ${id} AND stock + ${delta} >= 0
  `;

  if (affected === 0) {
    const existing = await prisma.product.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError(404, 'Product not found', 'NOT_FOUND');
    }
    throw new AppError(409, 'Stock cannot go below 0', 'CONFLICT');
  }

  const product = await prisma.product.findUnique({
    where: { id },
    include: { category: { select: { id: true, name: true } } },
  });

  return { product: formatProduct(product) };
}

export async function softDeleteProduct(id) {
  assertUuid(id, 'Product');

  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    throw new AppError(404, 'Product not found', 'NOT_FOUND');
  }

  const product = await prisma.product.update({
    where: { id },
    data: { isActive: false },
    include: { category: { select: { id: true, name: true } } },
  });

  return { product: formatProduct(product) };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function listCategories() {
  const items = await prisma.category.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return { items };
}

export async function createCategory(name) {
  const existing = await prisma.category.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'Category name already exists', 'CONFLICT');
  }

  const category = await prisma.category.create({
    data: { name },
    select: { id: true, name: true },
  });
  return { category };
}

export async function updateCategory(id, name) {
  assertUuid(id, 'Category');

  const current = await prisma.category.findUnique({ where: { id }, select: { id: true } });
  if (!current) {
    throw new AppError(404, 'Category not found', 'NOT_FOUND');
  }

  const duplicate = await prisma.category.findFirst({
    where: {
      id: { not: id },
      name: { equals: name, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new AppError(409, 'Category name already exists', 'CONFLICT');
  }

  const category = await prisma.category.update({
    where: { id },
    data: { name },
    select: { id: true, name: true },
  });
  return { category };
}

export async function deleteCategory(id) {
  assertUuid(id, 'Category');

  const current = await prisma.category.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!current) {
    throw new AppError(404, 'Category not found', 'NOT_FOUND');
  }

  const productCount = await prisma.product.count({ where: { categoryId: id } });
  if (productCount > 0) {
    throw new AppError(409, 'Cannot delete category that still has products', 'CONFLICT');
  }

  await prisma.category.delete({ where: { id } });
  return { category: current };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function listAdminOrders({ status, search, page, pageSize }) {
  const where = {};
  if (status) where.status = status;

  if (search) {
    where.OR = [
      { id: { startsWith: search, mode: 'insensitive' } },
      { user: { name: { contains: search, mode: 'insensitive' } } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        items: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: rows.map((o) => formatOrder(o, { includeCustomer: true })),
    page,
    pageSize,
    total,
  };
}

export async function getAdminOrderById(id) {
  assertUuid(id, 'Order');

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });

  if (!order) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  return { order: formatOrder(order, { includeCustomer: true }) };
}

const ALLOWED_TRANSITIONS = {
  PENDING: new Set(['PAID', 'CANCELLED']),
  PAID: new Set(['SHIPPED', 'CANCELLED']),
  SHIPPED: new Set(['DELIVERED', 'CANCELLED']),
  DELIVERED: new Set(),
  CANCELLED: new Set(),
};

export async function updateOrderStatus(id, targetStatus) {
  assertUuid(id, 'Order');

  const existing = await prisma.order.findUnique({
    where: { id },
    select: { id: true, status: true, paymentMethod: true },
  });

  if (!existing) {
    throw new AppError(404, 'Order not found', 'NOT_FOUND');
  }

  const allowed = ALLOWED_TRANSITIONS[existing.status] || new Set();
  if (!allowed.has(targetStatus)) {
    throw new AppError(
      409,
      `Cannot transition order from ${existing.status} to ${targetStatus}`,
      'INVALID_TRANSITION'
    );
  }

  // Only COD orders can be marked PAID manually by an admin.
  if (existing.status === 'PENDING' && targetStatus === 'PAID' && existing.paymentMethod !== 'COD') {
    throw new AppError(
      409,
      'ONLINE orders can only be marked PAID through Stripe payment',
      'INVALID_TRANSITION'
    );
  }

  if (targetStatus === 'CANCELLED') {
    const cancelled = await cancelOrder(id, { reason: 'admin_cancel' });
    const full = await prisma.order.findUnique({
      where: { id: cancelled.id },
      include: { items: true, user: { select: { id: true, name: true, email: true } } },
    });
    return { order: formatOrder(full, { includeCustomer: true }) };
  }

  // Optimistic concurrency check: if another admin updated the status first, count is 0.
  const updated = await prisma.order.updateMany({
    where: { id, status: existing.status },
    data: {
      status: targetStatus,
      ...(targetStatus === 'PAID' ? { paidAt: new Date() } : {}),
    },
  });

  if (updated.count === 0) {
    throw new AppError(409, 'Order was updated by someone else, refresh', 'CONFLICT');
  }

  return getAdminOrderById(id);
}

// ---------------------------------------------------------------------------
// Dashboard & Staff Users
// ---------------------------------------------------------------------------

export async function getDashboardStats() {
  const { start: dayStart, end: dayEnd } = istDayRange();
  const { start: monthStart, end: monthEnd } = istMonthRange();

  const [ordersToday, revenueAgg, newLeads] = await Promise.all([
    prisma.order.count({
      where: {
        createdAt: { gte: dayStart, lt: dayEnd },
        status: { not: 'CANCELLED' },
      },
    }),
    prisma.order.aggregate({
      _sum: { totalPaise: true },
      where: {
        paidAt: { gte: monthStart, lt: monthEnd },
        status: { not: 'CANCELLED' },
      },
    }),
    prisma.lead.count({
      where: { status: 'NEW' },
    }),
  ]);

  return {
    ordersToday,
    revenueThisMonthPaise: revenueAgg._sum.totalPaise || 0,
    newLeads,
  };
}

export async function createSalesUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'Email is already registered', 'EMAIL_TAKEN');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'SALES',
      },
      select: { id: true, name: true, email: true, role: true },
    });
    return { user };
  } catch (err) {
    if (err?.code === 'P2002') {
      throw new AppError(409, 'Email is already registered', 'EMAIL_TAKEN');
    }
    throw err;
  }
}
