import express, { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import * as adminController from '../controllers/admin.controller.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .default(12)
    .transform((n) => Math.min(50, Math.max(1, n))),
};

const imageUrlSchema = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || v.startsWith('/images/') || /^https?:\/\/.+/i.test(v),
    'imageUrl must be an http(s) URL, /images/ path, or empty'
  );

const listProductsQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  categoryId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().uuid().optional()),
  ...paginationQuery,
});

const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Name must be 2-120 chars').max(120),
  description: z.string().trim().max(2000).default(''),
  pricePaise: z.coerce.number().int().min(1).max(10_000_000),
  categoryId: z.string().uuid('Invalid categoryId'),
  imageUrl: imageUrlSchema.default(''),
  stock: z.coerce.number().int().min(0).max(1_000_000),
});

// .strict() rejects any unknown field including `stock` so edits cannot overwrite stock.
const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    pricePaise: z.coerce.number().int().min(1).max(10_000_000).optional(),
    categoryId: z.string().uuid('Invalid categoryId').optional(),
    imageUrl: imageUrlSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

const adjustStockSchema = z.object({
  delta: z
    .number({ invalid_type_error: 'delta must be an integer' })
    .int('delta must be an integer')
    .min(-100_000)
    .max(100_000)
    .refine((n) => n !== 0, 'delta must be non-zero'),
});

const categoryBodySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be 2-50 chars').max(50),
});

const listOrdersQuerySchema = z.object({
  status: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']).optional()),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  ...paginationQuery,
});

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

const createSalesUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, 'Password must be at most 72 bytes'),
  role: z.literal('SALES').default('SALES'),
});

router.get('/dashboard', asyncHandler(adminController.getDashboard));

router.get('/products', validate({ query: listProductsQuerySchema }), asyncHandler(adminController.getProducts));
router.post('/products', validate({ body: createProductSchema }), asyncHandler(adminController.createProduct));
router.patch('/products/:id', validate({ body: updateProductSchema }), asyncHandler(adminController.updateProduct));
router.patch('/products/:id/stock', validate({ body: adjustStockSchema }), asyncHandler(adminController.adjustProductStock));
router.delete('/products/:id', asyncHandler(adminController.deleteProduct));

router.get('/categories', asyncHandler(adminController.getCategories));
router.post('/categories', validate({ body: categoryBodySchema }), asyncHandler(adminController.createCategory));
router.patch('/categories/:id', validate({ body: categoryBodySchema }), asyncHandler(adminController.updateCategory));
router.delete('/categories/:id', asyncHandler(adminController.deleteCategory));

router.get('/orders', validate({ query: listOrdersQuerySchema }), asyncHandler(adminController.getOrders));
router.get('/orders/:id', asyncHandler(adminController.getOrderById));
router.patch('/orders/:id/status', validate({ body: updateOrderStatusSchema }), asyncHandler(adminController.updateOrderStatus));

router.post('/users', validate({ body: createSalesUserSchema }), asyncHandler(adminController.createUser));

router.post(
  '/uploads/product-image',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }),
  asyncHandler(adminController.uploadProductImage)
);

export default router;
