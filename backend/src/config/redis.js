const Redis = require('ioredis');
const env = require('./env');

const redis = new Redis(env.redisUrl, {
  maxRetriesPerRequest: 2,
  retryStrategy(times) {
    // Cap backoff — Redis being down should degrade gracefully,
    // not spin forever or crash the app.
    return Math.min(times * 200, 2000);
  },
  lazyConnect: false,
});

redis.on('error', (err) => {
  // Cache/rate-limit are non-critical paths. Log and let callers
  // fall back to "no cache" / "no rate limit" behavior.
  // eslint-disable-next-line no-console
  console.error('Redis error:', err.message);
});

redis.on('connect', () => {
  // eslint-disable-next-line no-console
  console.log('Redis connected');
});

module.exports = redis;
