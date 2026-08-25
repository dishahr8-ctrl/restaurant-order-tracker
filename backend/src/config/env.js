// Loads and validates required environment variables.
// Fails fast at startup rather than letting a missing secret
// surface as a confusing runtime error later.
require('dotenv').config();

const required = [
  'PG_HOST',
  'PG_PORT',
  'PG_USER',
  'PG_PASSWORD',
  'PG_DATABASE',
  'MONGO_URI',
  'REDIS_URL',
  'JWT_SECRET',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  // eslint-disable-next-line no-console
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

module.exports = {
  port: parseInt(process.env.PORT || '4000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  pg: {
    host: process.env.PG_HOST,
    port: parseInt(process.env.PG_PORT, 10),
    user: process.env.PG_USER,
    password: process.env.PG_PASSWORD,
    database: process.env.PG_DATABASE,
  },

  mongoUri: process.env.MONGO_URI,
  redisUrl: process.env.REDIS_URL,

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },

  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS || '10', 10),

  ordersListCacheTtlSeconds: parseInt(
    process.env.ORDERS_LIST_CACHE_TTL_SECONDS || '8',
    10
  ),

  rateLimit: {
    windowMs: parseInt(process.env.STATUS_UPDATE_RATE_WINDOW_MS || '60000', 10),
    max: parseInt(process.env.STATUS_UPDATE_RATE_MAX || '20', 10),
  },
};
