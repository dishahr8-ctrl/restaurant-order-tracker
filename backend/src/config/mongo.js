const mongoose = require('mongoose');
const env = require('./env');

let connected = false;

async function connectMongo() {
  if (connected) return mongoose.connection;

  mongoose.connection.on('error', (err) => {
    // Audit logging is best-effort — a Mongo outage must never
    // take down order creation/status updates. We just log loudly.
    // eslint-disable-next-line no-console
    console.error('MongoDB connection error:', err.message);
  });

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    connected = true;
    // eslint-disable-next-line no-console
    console.log('MongoDB connected');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('MongoDB initial connection failed (continuing without it):', err.message);
  }

  return mongoose.connection;
}

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectMongo, isMongoConnected, mongoose };
