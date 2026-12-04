'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const STATUS = Object.freeze({
  PENDING: 'Pending',
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes Requested',
});

/**
 * Opens (and creates, if needed) the SQLite database and ensures the
 * `submissions` table exists. Uses CREATE TABLE IF NOT EXISTS so restarting
 * the server never drops or alters existing data.
 */
function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS submissions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL,
      github_url TEXT NOT NULL,
      summary    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'Pending'
                 CHECK (status IN ('Pending', 'Approved', 'Changes Requested')),
      feedback   TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_created_at
      ON submissions (created_at DESC);
  `);

  return db;
}

module.exports = { openDatabase, STATUS };
