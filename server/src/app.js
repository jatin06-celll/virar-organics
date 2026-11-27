import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { generalLimiter } from './middleware/rateLimiters.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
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
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  })
);

app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// ============================================================================
// RAZORPAY WEBHOOK ROUTE MUST BE MOUNTED HERE (BEFORE express.json())
// Razorpay signature verification requires the raw unparsed request body
// (express.raw({ type: 'application/json' })), which express.json() would consume.
// ============================================================================

app.use(express.json({ limit: '100kb' }));

app.use('/api', generalLimiter);
app.use('/api', apiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
