/**
 * A typed application error. Route handlers/services throw these
 * so the central handler below can map them to a clean HTTP response
 * instead of leaking stack traces to the client.
 */
class AppError extends Error {
  constructor(statusCode, code, message, extra = {}) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...err.extra },
    });
  }

  // Postgres unique_violation (duplicate email, duplicate order_number, etc.)
  if (err.code === '23505') {
    return res.status(409).json({
      error: { code: 'DUPLICATE', message: 'Resource already exists' },
    });
  }

  // Postgres check_violation (e.g. invalid status value at the DB level)
  if (err.code === '23514') {
    return res.status(400).json({
      error: { code: 'INVALID_VALUE', message: 'Value violates a database constraint' },
    });
  }

  // Never leak internals to the client — log server-side, return a generic message.
  // eslint-disable-next-line no-console
  console.error('Unhandled error:', err);
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
  });
}

module.exports = { AppError, notFoundHandler, errorHandler };
