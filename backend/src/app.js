const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const authRoutes = require('./modules/auth/auth.routes');
const ordersRoutes = require('./modules/orders/orders.routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

// helmet's default Cross-Origin-Resource-Policy is "same-origin", which
// makes browsers block fetch() responses from a different origin (the
// Vite dev server on :5173 calling this API on :4000) at the network
// level — before the request even reaches CORS handling. That's the
// "Could not reach the server" error on the login screen. Since this is
// a public JSON API meant to be called cross-origin, relax that one policy.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/orders', ordersRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
