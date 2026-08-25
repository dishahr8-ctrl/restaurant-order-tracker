const express = require('express');
const { validate } = require('../../middleware/validate');
const { registerSchema, loginSchema } = require('./auth.validation');
const { registerHandler, loginHandler } = require('./auth.controller');

const router = express.Router();

router.post('/register', validate(registerSchema), registerHandler);
router.post('/login', validate(loginSchema), loginHandler);

module.exports = router;
