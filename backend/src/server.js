const env = require('./config/env');
const app = require('./app');
const { connectMongo } = require('./config/mongo');

async function start() {
  // Postgres and Redis connect lazily on first query via their pools/clients.
  // Mongo needs an explicit connect call; failures there are logged but
  // don't stop the server — audit logging degrades gracefully.
  await connectMongo();

  app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`Restaurant Order Tracker API listening on port ${env.port} (${env.nodeEnv})`);
  });
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal startup error:', err);
  process.exit(1);
});
