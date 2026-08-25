const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { query } = require('../../config/postgres');
const env = require('../../config/env');
const { AppError } = require('../../middleware/errorHandler');

async function register({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, env.bcryptSaltRounds);

  const result = await query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, role, created_at`,
    [name, email, passwordHash]
  );

  const user = result.rows[0];
  return { user, token: issueToken(user) };
}

async function login({ email, password }) {
  const result = await query(
    `SELECT id, name, email, password_hash, role FROM users WHERE email = $1`,
    [email]
  );
  const row = result.rows[0];

  // Same generic error whether the email doesn't exist or the password is
  // wrong — never reveal which one it was.
  if (!row) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(password, row.password_hash);
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  return { user, token: issueToken(user) };
}

function issueToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.jwt.secret,
    { expiresIn: env.jwt.expiresIn }
  );
}

module.exports = { register, login };
