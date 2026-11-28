import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Central Express error handler. Maps known error types to the exact
 * JSON error contract defined in docs/API_CONTRACT.md.
 */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const payload = { message: err.message };
    if (err.code) payload.code = err.code;
    return res.status(err.status).json({ ...payload, ...err.extra });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      })),
    });
  }

  // express.json() throws a SyntaxError with status 400 and a `body` property on malformed JSON.
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      message: 'Malformed JSON in request body',
      code: 'VALIDATION_ERROR',
    });
  }

  // express.json({ limit: '100kb' }) throws PayloadTooLargeError (status 413 / type entity.too.large).
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      message: 'Request body too large',
      code: 'VALIDATION_ERROR',
    });
  }

  // Prisma unique constraint violation
  if (err?.code === 'P2002') {
    return res.status(409).json({
      message: 'Resource already exists',
      code: 'CONFLICT',
    });
  }

  // Log full error details on the server; never expose stack traces to clients in production.
  if (env.NODE_ENV === 'production') {
    console.error('[Error]', err?.message || err);
  } else {
    console.error('[Error]', err);
  }

  return res.status(500).json({
    message: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}
