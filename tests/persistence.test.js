'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, tempDbPath, validBody } = require('./helpers');
const { openDatabase } = require('../server/db/database');
const { seedIfEmpty, SAMPLE_SUBMISSIONS } = require('../server/db/seed');

test('records and review decisions persist across a server restart', async () => {
  const dbPath = tempDbPath();

  let srv = await startServer(dbPath);
  const a = (await srv.request('POST', '/api/submissions', validBody({ title: 'Persist A' }))).json.data;
  const b = (await srv.request('POST', '/api/submissions', validBody({ title: 'Persist B' }))).json.data;
  await srv.request('PATCH', `/api/submissions/${a.id}/review`, { status: 'Approved' });
  await srv.request('PATCH', `/api/submissions/${b.id}/review`, { status: 'Changes Requested', feedback: 'Needs docs' });
  await srv.close();

  srv = await startServer(dbPath); // "restart"
  const list = (await srv.request('GET', '/api/submissions')).json.data;
  const byTitle = Object.fromEntries(list.map((s) => [s.title, s]));
  assert.equal(list.length, 2);
  assert.equal(byTitle['Persist A'].status, 'Approved');
  assert.equal(byTitle['Persist B'].status, 'Changes Requested');
  assert.equal(byTitle['Persist B'].feedback, 'Needs docs');
  await srv.close();
});

test('seeding fills an empty database once and never touches existing data', () => {
  const db = openDatabase(tempDbPath());
  assert.equal(seedIfEmpty(db), SAMPLE_SUBMISSIONS.length);
  assert.equal(seedIfEmpty(db), 0, 'second run must insert nothing');

  const statuses = db.prepare('SELECT DISTINCT status FROM submissions').all().map((r) => r.status).sort();
  assert.deepEqual(statuses, ['Approved', 'Changes Requested', 'Pending']);
  const withFeedback = db.prepare("SELECT feedback FROM submissions WHERE status = 'Changes Requested'").get();
  assert.ok(withFeedback.feedback);

  db.prepare("UPDATE submissions SET title = 'Edited by user' WHERE id = 1").run();
  seedIfEmpty(db);
  assert.equal(db.prepare('SELECT title FROM submissions WHERE id = 1').get().title, 'Edited by user');

  // A database that already has user data is never seeded.
  const db2 = openDatabase(tempDbPath());
  db2.prepare(
    "INSERT INTO submissions (title, github_url, summary, status, created_at, updated_at) VALUES ('Mine','https://github.com/a/b','my summary here','Pending','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')"
  ).run();
  assert.equal(seedIfEmpty(db2), 0);
  assert.equal(db2.prepare('SELECT COUNT(*) c FROM submissions').get().c, 1);
  db.close();
  db2.close();
});

test('opening an existing database does not drop its table or data', () => {
  const dbPath = tempDbPath();
  const first = openDatabase(dbPath);
  first.prepare(
    "INSERT INTO submissions (title, github_url, summary, status, created_at, updated_at) VALUES ('Keep','https://github.com/a/b','keep this summary','Pending','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')"
  ).run();
  first.close();
  const second = openDatabase(dbPath);
  assert.equal(second.prepare('SELECT COUNT(*) c FROM submissions').get().c, 1);
  second.close();
});
