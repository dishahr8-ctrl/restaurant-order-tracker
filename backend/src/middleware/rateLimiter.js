const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redis = require('../config/redis');
const env = require('../config/env');

/**
 * Rate limits the order status-update endpoint per authenticated user
 * (falls back to IP if unauthenticated, though this route requires auth).
 * Backed by Redis so the limit is shared across multiple app instances —
 * this is the piece of the design that matters once you scale horizontally.
 */
const statusUpdateLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || req.ip,
  store: new RedisStore({
    // rate-limit-redis expects a call-style sendCommand
    sendCommand: (...args) => redis.call(...args),
    prefix: 'rl:status-update:',
  }),
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many status update requests. Please slow down and try again shortly.',
      },
    });
  },
});

module.exports = { statusUpdateLimiter };
