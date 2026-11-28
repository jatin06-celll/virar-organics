import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import * as catalogController from '../controllers/catalog.controller.js';

const router = Router();

const uuidSchema = z.string().uuid('Invalid UUID');

const listProductsQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100, 'Search query must be at most 100 characters')
    .optional()
    .transform((v) => (v ? v : undefined)),
  categoryId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(uuidSchema.optional()),
  page: z.coerce
    .number()
    .int()
    .min(1, 'Page must be at least 1')
    .default(1),
  pageSize: z.coerce
    .number()
    .int()
    .default(12)
    .transform((n) => Math.min(50, Math.max(1, n))),
  ids: z
    .string()
    .trim()
    .optional()
    .transform((v) => {
      if (!v) return undefined;
      return v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    })
    .pipe(
      z
        .array(uuidSchema)
        .max(50, 'At most 50 product ids are allowed')
        .optional()
    ),
});

router.get('/categories', asyncHandler(catalogController.getCategories));

router.get(
  '/products',
  validate({ query: listProductsQuerySchema }),
  asyncHandler(catalogController.getProducts)
);

router.get('/products/:id', asyncHandler(catalogController.getProductById));

export default router;
