import rateLimit from 'express-rate-limit';

// Utility helper to skip rate limiting for the automated test suite
const isTestEnv = () => process.env.NODE_ENV === 'test';

/**
 * General API rate limiter to protect all endpoints from abuse
 */
export const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 120, // Limit each IP to 120 requests per minute
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  skip: isTestEnv,
  message: {
    message: 'Too many requests from this IP, please try again after a minute.',
  },
});

/**
 * Strict authentication rate limiter for brute-force prevention
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'test' ? 0 : 200, // 0 = unlimited in test mode, 200 otherwise for a safer local dev ceiling
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTestEnv,
  message: {
    message: 'Too many login or registration attempts. Please try again after 15 minutes.',
  },
});
