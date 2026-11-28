import { z } from 'zod';

export const indianPhoneSchema = z
  .string()
  .transform((v) => v.trim().replace(/[\s-]/g, ''))
  .refine(
    (v) => /^(?:\+91|0)?[6-9]\d{9}$/.test(v),
    'Enter a valid 10-digit Indian mobile number'
  )
  .transform((v) => v.replace(/^(?:\+91|0)/, ''));

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Pincode must be a 6-digit number');

export const addressSchema = z.object({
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
  state: z.string().trim().min(2, 'Please select a state').max(60),
  pincode: pincodeSchema,
});

/**
 * Converts a rupee input string/number to integer paise safely using Math.round(rupees * 100).
 */
export function rupeesToPaise(rupees) {
  const num = typeof rupees === 'string' ? Number.parseFloat(rupees) : rupees;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}
