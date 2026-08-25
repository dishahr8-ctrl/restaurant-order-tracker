const ordersService = require('./orders.service');

async function createOrderHandler(req, res, next) {
  try {
    const order = await ordersService.createOrder({
      itemSummary: req.body.itemSummary,
      createdBy: req.user.id,
      actorEmail: req.user.email,
    });
    res.status(201).json({ data: order });
  } catch (err) {
    next(err);
  }
}

async function listOrdersHandler(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    const result = await ordersService.listOrders({ status, page, limit });
    res.status(200).json({
      data: result.orders,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

async function getOrderHandler(req, res, next) {
  try {
    const order = await ordersService.getOrderById(req.params.id);
    res.status(200).json({ data: order });
  } catch (err) {
    next(err);
  }
}

async function updateStatusHandler(req, res, next) {
  try {
    const order = await ordersService.updateOrderStatus({
      orderId: req.params.id,
      requestedStatus: req.body.status,
      actorId: req.user.id,
      actorEmail: req.user.email,
      metadata: { ip: req.ip, userAgent: req.headers['user-agent'] },
    });
    res.status(200).json({ data: order });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createOrderHandler,
  listOrdersHandler,
  getOrderHandler,
  updateStatusHandler,
};
