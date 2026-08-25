const { z } = require('zod');

const createOrderSchema = z.object({
  itemSummary: z.string().trim().min(1, 'itemSummary is required').max(500),
});

const updateStatusSchema = z.object({
  status: z.enum(['preparing', 'ready', 'completed'], {
    errorMap: () => ({ message: 'status must be one of: preparing, ready, completed' }),
  }),
});

const listOrdersQuerySchema = z.object({
  status: z.enum(['preparing', 'ready', 'completed']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const orderIdParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
});

module.exports = {
  createOrderSchema,
  updateStatusSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
};
