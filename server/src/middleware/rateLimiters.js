import rateLimit from 'express-rate-limit';

function rateLimitHandler(_req, res) {
  res.status(429).json({
    message: 'Too many requests, please try again later',
    code: 'RATE_LIMITED',
  });
}

// General API limiter: 300 requests per 15 minutes per IP
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});

// Strict limiter for auth (login/register) and public bulk enquiry form: 10 requests per 15 minutes per IP
export const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});
