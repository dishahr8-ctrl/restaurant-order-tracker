const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { statusUpdateLimiter } = require('../../middleware/rateLimiter');
const {
  createOrderSchema,
  updateStatusSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
} = require('./orders.validation');
const {
  createOrderHandler,
  listOrdersHandler,
  getOrderHandler,
  updateStatusHandler,
} = require('./orders.controller');

const router = express.Router();

// All order routes require an authenticated staff member.
router.use(requireAuth);

router.post('/', validate(createOrderSchema), createOrderHandler);

router.get('/', validate(listOrdersQuerySchema, 'query'), listOrdersHandler);

router.get('/:id', validate(orderIdParamSchema, 'params'), getOrderHandler);

// The contended endpoint: rate-limited in addition to auth + validation.
router.patch(
  '/:id/status',
  statusUpdateLimiter,
  validate(orderIdParamSchema, 'params'),
  validate(updateStatusSchema),
  updateStatusHandler
);

module.exports = router;
