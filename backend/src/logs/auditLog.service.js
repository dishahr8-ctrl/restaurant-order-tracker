const AuditLog = require('./auditLog.model');
const { isMongoConnected } = require('../config/mongo');

/**
 * Fire-and-forget audit write. Deliberately NOT awaited by callers that
 * are on the critical path (order creation / status update) — a Mongo
 * outage must never fail or slow down an order update. We just log
 * failures server-side so they're visible without affecting the client.
 */
function recordAuditEvent(event) {
  if (!isMongoConnected()) {
    // eslint-disable-next-line no-console
    console.warn('Skipping audit log write — MongoDB not connected:', event.action);
    return;
  }

  AuditLog.create(event).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to write audit log:', err.message);
  });
}

module.exports = { recordAuditEvent };
