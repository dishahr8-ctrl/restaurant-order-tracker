const authService = require('./auth.service');

async function registerHandler(req, res, next) {
  try {
    const { user, token } = await authService.register(req.body);
    res.status(201).json({ data: { user, token } });
  } catch (err) {
    next(err);
  }
}

async function loginHandler(req, res, next) {
  try {
    const { user, token } = await authService.login(req.body);
    res.status(200).json({ data: { user, token } });
  } catch (err) {
    next(err);
  }
}

module.exports = { registerHandler, loginHandler };
