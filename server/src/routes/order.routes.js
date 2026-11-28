import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import * as orderController from '../controllers/order.controller.js';

const router = Router();

const indianPhoneSchema = z
  .string()
  .transform((v) => v.trim().replace(/[\s-]/g, ''))
  .refine((v) => /^(?:\+91|0)?[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number')
  .transform((v) => v.replace(/^(?:\+91|0)/, ''));

const addressSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  phone: indianPhoneSchema,
  line1: z.string().trim().min(5, 'Address line 1 must be at least 5 characters').max(120),
  line2: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined)),
  city: z.string().trim().min(2, 'City is required').max(60),
  state: z.string().trim().min(2, 'State is required').max(60),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Pincode must be a 6-digit number'),
});

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid productId'),
        qty: z.coerce
          .number()
          .int('Quantity must be an integer')
          .min(1, 'Quantity must be at least 1')
          .max(100, 'Quantity must be at most 100'),
      })
    )
    .min(1, 'Cart must contain at least 1 item')
    .max(50, 'Cart can contain at most 50 lines'),
  address: addressSchema,
  paymentMethod: z.enum(['COD', 'ONLINE']),
});

const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .default(12)
    .transform((n) => Math.min(50, Math.max(1, n))),
});

router.use(requireAuth, requireRole('CUSTOMER'));

router.post('/', validate({ body: createOrderSchema }), asyncHandler(orderController.createOrder));
router.get('/my', validate({ query: listOrdersQuerySchema }), asyncHandler(orderController.getMyOrders));
router.get('/:id', asyncHandler(orderController.getMyOrderById));
router.post('/:id/pay', asyncHandler(orderController.payOrder));
router.post('/:id/cancel', asyncHandler(orderController.cancelMyOrder));

export default router;
