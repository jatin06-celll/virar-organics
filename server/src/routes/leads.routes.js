import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import * as leadsController from '../controllers/leads.controller.js';

const router = Router();

// Strip C0 control characters (keep tab/newline for multi-line messages) and trim.
function cleanString(value, { allowNewlines = false } = {}) {
  const pattern = allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g;
  return value.replace(pattern, '').trim();
}

const indianPhoneSchema = z
  .string()
  .transform((v) => cleanString(v).replace(/[\s-]/g, ''))
  .refine((v) => /^(?:\+91|0)?[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number')
  .transform((v) => v.replace(/^(?:\+91|0)/, ''));

const createLeadSchema = z.object({
  name: z
    .string()
    .transform((v) => cleanString(v))
    .pipe(z.string().min(2, 'Name must be at least 2 characters').max(80, 'Name must be at most 80 characters')),
  phone: indianPhoneSchema,
  email: z
    .string()
    .transform((v) => cleanString(v).toLowerCase())
    .pipe(z.string().email('Valid email is required')),
  productId: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? cleanString(v) : undefined))
    .pipe(z.string().uuid('Invalid productId').optional()),
  quantity: z.coerce
    .number()
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1')
    .max(100000, 'Quantity must be at most 100000'),
  message: z
    .string()
    .optional()
    .default('')
    .transform((v) => cleanString(v, { allowNewlines: true }))
    .pipe(z.string().max(1000, 'Message must be at most 1000 characters')),
  website: z
    .string()
    .optional()
    .transform((v) => (v ? cleanString(v) : '')),
});

router.post(
  '/',
  strictLimiter,
  validate({ body: createLeadSchema }),
  asyncHandler(leadsController.createLead)
);

export default router;
