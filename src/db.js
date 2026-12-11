// Database layer.
// - Production: real Postgres via DATABASE_URL (e.g. free Neon / Supabase).
// - Local dev & tests: PGlite (Postgres compiled to WASM) so there is zero setup.
// Both speak the same SQL, so the app code does not care which one it gets.

const fs = require('fs');
const path = require('path');

const SCHEMA = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

const SEED_USERS = [
  { email: 'alice@ajaia.test', name: 'Alice Khan' },
  { email: 'bob@ajaia.test', name: 'Bob Ahmed' },
  { email: 'carol@ajaia.test', name: 'Carol Malik' },
];

async function createDb({ url = process.env.DATABASE_URL, dataDir } = {}) {
  let query;
  let close;

  if (url) {
    const { Pool } = require('pg');
    const pool = new Pool({
      connectionString: url,
      ssl: url.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    query = async (sql, params = []) => (await pool.query(sql, params)).rows;
    close = () => pool.end();
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    // dataDir undefined => in-memory (used by tests)
    const pg = dataDir ? new PGlite(dataDir) : new PGlite();
    query = async (sql, params = []) => (await pg.query(sql, params)).rows;
    close = () => pg.close();
  }

  // Run schema statements one by one (PGlite + pg both fine with this).
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) {
    await query(stmt);
  }
  for (const u of SEED_USERS) {
    await query(
      'INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
      [u.email, u.name]
    );
  }

  return { query, close };
}

module.exports = { createDb, SEED_USERS };
