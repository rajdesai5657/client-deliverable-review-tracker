'use strict';

const config = require('./config');
const { openDatabase } = require('./db/database');
const { seedIfEmpty } = require('./db/seed');
const { createApp } = require('./app');

const db = openDatabase(config.DB_PATH);
const seeded = seedIfEmpty(db);
if (seeded) console.log(`Seeded ${seeded} demo submissions (database was empty).`);

const app = createApp(db, { publicDir: config.PUBLIC_DIR });

const server = app.listen(config.PORT, () => {
  console.log(`Client Deliverable Review Tracker running at http://localhost:${config.PORT}`);
  console.log(`  Developer dashboard: http://localhost:${config.PORT}/`);
  console.log(`  Reviewer dashboard:  http://localhost:${config.PORT}/reviewer`);
  console.log(`  Database file:       ${config.DB_PATH}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
