import rateLimit from 'express-rate-limit';

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Rate limit reached',
    message: 'Too many requests in a short window. Please pause briefly and try again.',
  },
});

export const intentRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Intent rate limit reached',
    message: 'Please wait a few seconds before submitting another intent instruction.',
  },
});
