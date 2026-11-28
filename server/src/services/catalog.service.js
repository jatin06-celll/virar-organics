import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';

const uuidSchema = z.string().uuid();

export function formatProduct(product) {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    pricePaise: product.pricePaise,
    imageUrl: product.imageUrl,
    stock: product.stock,
    inStock: product.stock > 0,
    isActive: product.isActive,
    category: product.category
      ? { id: product.category.id, name: product.category.name }
      : undefined,
  };
}

export async function listCategories() {
  const items = await prisma.category.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return { items };
}

export async function listPublicProducts({ search, categoryId, page, pageSize, ids }) {
  const where = { isActive: true };

  if (categoryId) {
    where.categoryId = categoryId;
  }

  if (ids && ids.length > 0) {
    where.id = { in: ids };
  }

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
      orderBy: { name: 'asc' },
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

export async function getPublicProductById(id) {
  // Malformed UUIDs must return 404 NOT_FOUND on public product detail (never 500).
  if (!uuidSchema.safeParse(id).success) {
    throw new AppError(404, 'Product not found', 'NOT_FOUND');
  }

  const product = await prisma.product.findFirst({
    where: { id, isActive: true },
    include: { category: { select: { id: true, name: true } } },
  });

  if (!product) {
    throw new AppError(404, 'Product not found', 'NOT_FOUND');
  }

  return { product: formatProduct(product) };
}
