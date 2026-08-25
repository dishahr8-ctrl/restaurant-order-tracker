const { query } = require('../../config/postgres');

async function insertOrder(client, { itemSummary, createdBy }) {
  const result = await client.query(
    `INSERT INTO orders (item_summary, created_by)
     VALUES ($1, $2)
     RETURNING id, order_number, item_summary, status, version, created_by, created_at, updated_at`,
    [itemSummary, createdBy]
  );
  return result.rows[0];
}

/**
 * Locks the order row for the duration of the caller's transaction.
 * Any other transaction trying to lock the same row will block here
 * until this one commits or rolls back — this is the mechanism that
 * makes the status-transition logic safe under concurrent requests.
 */
async function lockOrderForUpdate(client, id) {
  const result = await client.query(
    `SELECT id, order_number, item_summary, status, version, created_at, updated_at
     FROM orders
     WHERE id = $1
     FOR UPDATE`,
    [id]
  );
  return result.rows[0] || null;
}

async function updateOrderStatus(client, id, newStatus, expectedVersion) {
  const result = await client.query(
    `UPDATE orders
     SET status = $1, version = version + 1
     WHERE id = $2 AND version = $3
     RETURNING id, order_number, item_summary, status, version, created_at, updated_at`,
    [newStatus, id, expectedVersion]
  );
  return result.rows[0] || null;
}

async function findOrderById(id) {
  const result = await query(
    `SELECT id, order_number, item_summary, status, version, created_at, updated_at
     FROM orders WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function listOrders({ status, page, limit }) {
  const offset = (page - 1) * limit;
  const params = [];
  let where = '';

  if (status) {
    params.push(status);
    where = `WHERE status = $${params.length}`;
  }

  params.push(limit);
  const limitIdx = params.length;
  params.push(offset);
  const offsetIdx = params.length;

  const rowsResult = await query(
    `SELECT id, order_number, item_summary, status, version, created_at, updated_at
     FROM orders
     ${where}
     ORDER BY created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );

  const countParams = status ? [status] : [];
  const countResult = await query(
    `SELECT COUNT(*)::int AS total FROM orders ${where}`,
    countParams
  );

  return {
    orders: rowsResult.rows,
    total: countResult.rows[0].total,
  };
}

module.exports = {
  insertOrder,
  lockOrderForUpdate,
  updateOrderStatus,
  findOrderById,
  listOrders,
};
