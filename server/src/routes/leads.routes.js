import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { todayIstDateString } from '../utils/istDate.js';
import * as leadsController from '../controllers/leads.controller.js';

const router = Router();

// Strip C0 control characters (keep tab/newline for multi-line messages) and trim.
function cleanString(value, { allowNewlines = false } = {}) {
  const pattern = allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g;
  return value.replace(pattern, '').trim();
}

function isRealCalendarDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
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

const listLeadsQuerySchema = z.object({
  status: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'LOST']).optional()),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .default(12)
    .transform((n) => Math.min(50, Math.max(1, n))),
});

const updateLeadSchema = z
  .object({
    status: z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'LOST']).optional(),
    followUpDate: z
      .union([z.string().trim(), z.null()])
      .optional()
      .refine(
        (val) => val === undefined || val === null || isRealCalendarDate(val),
        'followUpDate must be a valid YYYY-MM-DD calendar date or null'
      )
      .refine(
        (val) => val === undefined || val === null || val >= todayIstDateString(),
        'followUpDate cannot be earlier than today (IST)'
      ),
  })
  .refine(
    (data) => data.status !== undefined || data.followUpDate !== undefined,
    'At least one of status or followUpDate must be provided'
  );

const addNoteSchema = z.object({
  text: z
    .string()
    .transform((v) => cleanString(v, { allowNewlines: true }))
    .pipe(z.string().min(1, 'Note text is required').max(1000, 'Note must be at most 1000 characters')),
});

// Public Bulk Order Enquiry
router.post(
  '/',
  strictLimiter,
  validate({ body: createLeadSchema }),
  asyncHandler(leadsController.createLead)
);

// CRM routes (ADMIN and SALES only)
router.get(
  '/',
  requireAuth,
  requireRole('ADMIN', 'SALES'),
  validate({ query: listLeadsQuerySchema }),
  asyncHandler(leadsController.getLeads)
);

// Must be mounted before /:id so "today" is not treated as an id.
router.get(
  '/today',
  requireAuth,
  requireRole('ADMIN', 'SALES'),
  asyncHandler(leadsController.getTodayLeads)
);

router.get(
  '/:id',
  requireAuth,
  requireRole('ADMIN', 'SALES'),
  asyncHandler(leadsController.getLeadById)
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN', 'SALES'),
  validate({ body: updateLeadSchema }),
  asyncHandler(leadsController.updateLead)
);

router.post(
  '/:id/notes',
  requireAuth,
  requireRole('ADMIN', 'SALES'),
  validate({ body: addNoteSchema }),
  asyncHandler(leadsController.addLeadNote)
);

export default router;
