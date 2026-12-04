'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../server/db/database');
const { createApp } = require('../server/app');
const config = require('../server/config');

/** Starts the real app on a random port with its own SQLite file. */
async function startServer(dbPath) {
  const db = openDatabase(dbPath);
  const app = createApp(db, { publicDir: config.PUBLIC_DIR });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    base,
    db,
    async request(method, url, body, { raw } = {}) {
      const res = await fetch(base + url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, json, text, headers: res.headers };
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

function tempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-tracker-'));
  return path.join(dir, 'database', 'test.db');
}

const validBody = (overrides = {}) => ({
  title: 'Billing Dashboard',
  github_url: 'https://github.com/octo-org/billing-dashboard',
  summary: 'Admin dashboard for invoices and payment history.',
  ...overrides,
});

module.exports = { startServer, tempDbPath, validBody };
