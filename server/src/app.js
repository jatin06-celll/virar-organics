import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { generalLimiter } from './middleware/rateLimiters.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { asyncHandler } from './middleware/asyncHandler.js';
import { handleStripeWebhook } from './controllers/webhook.controller.js';
import apiRouter from './routes/index.js';

const app = express();

// Trust the first proxy (Render) so req.ip and rate limiting use the real client IP.
app.set('trust proxy', 1);

app.use(helmet());

const allowedOrigins = new Set([env.CLIENT_URL]);
if (env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:5173');
}

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (curl, server-to-server, health checks).
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      // Omit Access-Control-Allow-Origin for unknown origins instead of throwing a 500.
      return callback(null, false);
    },
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  })
);

app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// ============================================================================
// STRIPE WEBHOOK ROUTE MUST BE MOUNTED HERE (BEFORE express.json())
// Stripe signature verification requires the raw unparsed request body
// (express.raw({ type: 'application/json' })), which express.json() would consume.
// ============================================================================
app.post(
  '/api/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  asyncHandler(handleStripeWebhook)
);

app.use(express.json({ limit: '100kb' }));

app.use('/api', generalLimiter);
app.use('/api', apiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
