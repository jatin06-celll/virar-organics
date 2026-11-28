import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { strictLimiter } from '../middleware/rateLimiters.js';
import { requireAuth } from '../middleware/requireAuth.js';
import * as authController from '../controllers/auth.controller.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80, 'Name must be at most 80 characters'),
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, 'Password must be at most 72 bytes'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required').max(72, 'Password must be at most 72 characters'),
});

router.post(
  '/register',
  strictLimiter,
  validate({ body: registerSchema }),
  asyncHandler(authController.register)
);

router.post(
  '/login',
  strictLimiter,
  validate({ body: loginSchema }),
  asyncHandler(authController.login)
);

router.get('/me', requireAuth, asyncHandler(authController.me));

export default router;
