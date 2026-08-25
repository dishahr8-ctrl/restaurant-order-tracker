const { mongoose } = require('../config/mongo');

/**
 * Write-heavy, unstructured activity log — every attempted and
 * successful order status change. This is what makes the concurrency
 * scenario demonstrable: a rejected attempt is logged with its reason,
 * not just silently dropped.
 */
const auditLogSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, index: true },
    orderNumber: { type: Number, required: true },
    actorId: { type: String, required: true },
    actorEmail: { type: String },
    action: {
      type: String,
      required: true,
      enum: ['ORDER_CREATED', 'STATUS_CHANGE_SUCCESS', 'STATUS_CHANGE_REJECTED'],
    },
    fromStatus: { type: String },
    toStatus: { type: String },
    reason: { type: String }, // populated when rejected
    metadata: {
      ip: String,
      userAgent: String,
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ orderId: 1, createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
