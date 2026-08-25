const { withTransaction } = require('../../config/postgres');
const redis = require('../../config/redis');
const env = require('../../config/env');
const repo = require('./orders.repository');
const { AppError } = require('../../middleware/errorHandler');
const { recordAuditEvent } = require('../../logs/auditLog.service');

// The fixed status flow. This map is the single source of truth for
// "what's a legal next state" — both the repository layer and the DB
// CHECK constraint exist beneath it as defense in depth, but this is
// where the actual business rule lives.
const ALLOWED_TRANSITIONS = {
  preparing: 'ready',
  ready: 'completed',
  completed: null, // terminal state — no further transitions
};

const CACHE_KEY_PREFIX = 'cache:orders:list:';

function cacheKeyFor({ status, page, limit }) {
  return `${CACHE_KEY_PREFIX}${status || 'all'}:${page}:${limit}`;
}

async function invalidateListCache() {
  try {
    const keys = await redis.keys(`${CACHE_KEY_PREFIX}*`);
    if (keys.length > 0) {
      await redis.del(keys);
    }
  } catch (err) {
    // Cache invalidation failing should never fail the request —
    // worst case, stale data is served until the TTL expires.
    // eslint-disable-next-line no-console
    console.error('Cache invalidation failed:', err.message);
  }
}

async function createOrder({ itemSummary, createdBy, actorEmail }) {
  const order = await withTransaction(async (client) => {
    return repo.insertOrder(client, { itemSummary, createdBy });
  });

  await invalidateListCache();

  recordAuditEvent({
    orderId: order.id,
    orderNumber: order.order_number,
    actorId: createdBy,
    actorEmail,
    action: 'ORDER_CREATED',
    toStatus: order.status,
  });

  return order;
}

async function listOrders({ status, page, limit }) {
  const key = cacheKeyFor({ status, page, limit });

  try {
    const cached = await redis.get(key);
    if (cached) {
      return { ...JSON.parse(cached), fromCache: true };
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Redis read failed, falling back to DB:', err.message);
  }

  const result = await repo.listOrders({ status, page, limit });
  const payload = {
    orders: result.orders,
    pagination: { page, limit, total: result.total },
  };

  try {
    await redis.set(key, JSON.stringify(payload), 'EX', env.ordersListCacheTtlSeconds);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Redis write failed (non-fatal):', err.message);
  }

  return { ...payload, fromCache: false };
}

async function getOrderById(id) {
  const order = await repo.findOrderById(id);
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${id} not found`);
  }
  return order;
}

/**
 * The critical path: transition an order's status under a row-level
 * lock so two near-simultaneous requests can never both succeed against
 * the same stale state.
 *
 * Sequence:
 *   1. BEGIN
 *   2. SELECT ... FOR UPDATE  -> blocks if another tx holds the lock
 *   3. Validate requested transition against ALLOWED_TRANSITIONS,
 *      using the *just-locked, just-read* status (never a value read
 *      before the lock was acquired).
 *   4. UPDATE ... WHERE version = $expected (belt-and-braces optimistic
 *      check on top of the row lock) and COMMIT.
 *   5. On any invalid transition, ROLLBACK and return 409 with the
 *      authoritative current status so the client can reconcile its UI.
 *
 * The Mongo audit write happens AFTER the Postgres transaction settles,
 * and is never allowed to affect its outcome (see auditLog.service.js).
 */
async function updateOrderStatus({ orderId, requestedStatus, actorId, actorEmail, metadata }) {
  const outcome = await withTransaction(async (client) => {
    const order = await repo.lockOrderForUpdate(client, orderId);

    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${orderId} not found`);
    }

    const allowedNext = ALLOWED_TRANSITIONS[order.status];

    if (allowedNext !== requestedStatus) {
      // Distinguish "already there" from "invalid jump" for a clearer message,
      // but both are the same HTTP conflict outcome.
      const message =
        order.status === requestedStatus
          ? `Order is already in status "${order.status}"`
          : `Cannot move order from "${order.status}" to "${requestedStatus}". ` +
            `Allowed next status: ${allowedNext ?? 'none (order is already completed)'}`;

      return {
        success: false,
        currentStatus: order.status,
        currentVersion: order.version,
        message,
      };
    }

    const updated = await repo.updateOrderStatus(
      client,
      orderId,
      requestedStatus,
      order.version
    );

    if (!updated) {
      // Version mismatch despite holding the row lock should not be
      // reachable in normal operation (the lock serializes writers),
      // but we guard it anyway rather than assume.
      return {
        success: false,
        currentStatus: order.status,
        currentVersion: order.version,
        message: 'Order was modified concurrently. Please retry.',
      };
    }

    return { success: true, order: updated, fromStatus: order.status };
  });

  if (!outcome.success) {
    recordAuditEvent({
      orderId,
      orderNumber: outcome.order?.order_number,
      actorId,
      actorEmail,
      action: 'STATUS_CHANGE_REJECTED',
      fromStatus: outcome.currentStatus,
      toStatus: requestedStatus,
      reason: outcome.message,
      metadata,
    });

    throw new AppError(409, 'INVALID_TRANSITION', outcome.message, {
      currentStatus: outcome.currentStatus,
    });
  }

  await invalidateListCache();

  recordAuditEvent({
    orderId,
    orderNumber: outcome.order.order_number,
    actorId,
    actorEmail,
    action: 'STATUS_CHANGE_SUCCESS',
    fromStatus: outcome.fromStatus,
    toStatus: outcome.order.status,
    metadata,
  });

  return outcome.order;
}

module.exports = { createOrder, listOrders, getOrderById, updateOrderStatus };
