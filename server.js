const path = require('path');
const { createDb } = require('./src/db');
const { createApp } = require('./src/app');

const PORT = process.env.PORT || 3000;

(async () => {
  // No DATABASE_URL => local Postgres-in-WASM stored in ./data (survives restarts).
  const db = await createDb({ dataDir: path.join(__dirname, 'data') });
  const app = createApp(db);
  app.listen(PORT, () => console.log(`Ajaia Docs running on http://localhost:${PORT}`));
})().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
