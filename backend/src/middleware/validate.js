const { AppError } = require('./errorHandler');

/**
 * Wraps a Zod schema into Express middleware. Validates req.body
 * (or another part of the request) and replaces it with the parsed,
 * type-coerced result. Never trusts the frontend to have validated first.
 *
 * Usage: router.post('/orders', validate(createOrderSchema), controller)
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request failed validation', { fields })
      );
    }
    req[source] = result.data;
    return next();
  };
}

module.exports = { validate };
