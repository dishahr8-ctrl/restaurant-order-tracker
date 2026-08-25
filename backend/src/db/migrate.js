// Minimal migration runner: executes every .sql file in
// src/db/migrations, in filename order, inside one transaction.
// Good enough for a 2-day project — for a real system you'd
// track applied migrations in a table instead of re-running all.
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/postgres');

async function migrate() {
  const dir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      // eslint-disable-next-line no-console
      console.log(`Applying migration: ${file}`);
      await client.query(sql);
    }
    // eslint-disable-next-line no-console
    console.log('Migrations complete.');
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Migration failed:', err);
  process.exit(1);
});
