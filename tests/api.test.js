'use strict';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, tempDbPath, validBody } = require('./helpers');

let srv;
before(async () => { srv = await startServer(tempDbPath()); });
after(async () => { await srv.close(); });

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe('POST /api/submissions', () => {
  test('creates a submission with Pending status (201)', async () => {
    const res = await srv.request('POST', '/api/submissions', validBody({ title: '  Create OK  ' }));
    assert.equal(res.status, 201);
    assert.equal(res.json.success, true);
    assert.equal(res.json.data.status, 'Pending');
    assert.equal(res.json.data.title, 'Create OK', 'title should be trimmed');
    assert.equal(res.json.data.feedback, null);
    assert.ok(res.json.data.id > 0);
    assert.ok(res.json.data.created_at && res.json.data.updated_at);
  });

  test('rejects an invalid GitHub URL (400)', async () => {
    const bad = [
      'not-a-url',
      'http://github.com/owner/repo',
      'https://gitlab.com/owner/repo',
      'https://github.com/owner',
      'https://github.com/owner/repo/issues',
      'https://github.com.evil.com/owner/repo',
      'https://evil.com/github.com/owner/repo',
      'https://user:pw@github.com/owner/repo',
      'https://github.com/owner:8443/repo',
      'https://github.com:8443/owner/repo',
      'https://github.com/owner/.git',
      'https://github.com/owner/..git',
      'https://github.com/owner/..',
      'javascript:alert(1)',
      '',
    ];
    for (const github_url of bad) {
      const res = await srv.request('POST', '/api/submissions', validBody({ github_url, title: `Bad ${github_url}` }));
      assert.equal(res.status, 400, `expected 400 for "${github_url}"`);
      assert.ok(res.json.error.details.github_url, `expected github_url error for "${github_url}"`);
    }
  });

  test('accepts valid GitHub URL variants', async () => {
    const good = [
      'https://github.com/owner/repo',
      'https://github.com/owner/repo/',
      'https://github.com/owner/repo.git',
      'HTTPS://GitHub.com/owner/repo',
      'https://www.github.com/Owner-1/my.repo_name',
    ];
    for (const github_url of good) {
      const res = await srv.request('POST', '/api/submissions', validBody({ github_url, title: `Good ${github_url}` }));
      assert.equal(res.status, 201, `expected 201 for "${github_url}"`);
    }
  });

  test('rejects empty / whitespace-only title (400)', async () => {
    for (const title of ['', '   ', undefined, 42]) {
      const res = await srv.request('POST', '/api/submissions', validBody({ title }));
      assert.equal(res.status, 400);
      assert.ok(res.json.error.details.title);
    }
  });

  test('rejects empty / whitespace-only summary (400)', async () => {
    for (const summary of ['', '    ', undefined]) {
      const res = await srv.request('POST', '/api/submissions', validBody({ summary }));
      assert.equal(res.status, 400);
      assert.ok(res.json.error.details.summary);
    }
  });

  test('accepts a very short summary (only non-empty is required)', async () => {
    const res = await srv.request('POST', '/api/submissions', validBody({ title: 'Short summary', summary: 'Todo app' }));
    assert.equal(res.status, 201);
  });

  test('reports every invalid field at once', async () => {
    const res = await srv.request('POST', '/api/submissions', {});
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.json.error.details).sort(), ['github_url', 'summary', 'title']);
  });

  test('ignores client-supplied status (always Pending)', async () => {
    const res = await srv.request('POST', '/api/submissions', validBody({ title: 'Sneaky', status: 'Approved' }));
    assert.equal(res.status, 201);
    assert.equal(res.json.data.status, 'Pending');
  });

  test('rejects an accidental immediate duplicate (409) but allows it later fields differing', async () => {
    const body = validBody({ title: 'Double click' });
    const first = await srv.request('POST', '/api/submissions', body);
    const second = await srv.request('POST', '/api/submissions', body);
    assert.equal(first.status, 201);
    assert.equal(second.status, 409);
    const different = await srv.request('POST', '/api/submissions', { ...body, title: 'Double click 2' });
    assert.equal(different.status, 201);
  });

  test('stores SQL-injection-looking text safely (parameterized queries)', async () => {
    const title = "x'); DROP TABLE submissions;--";
    const res = await srv.request('POST', '/api/submissions', validBody({ title }));
    assert.equal(res.status, 201);
    const list = await srv.request('GET', '/api/submissions');
    assert.equal(list.status, 200);
    assert.ok(list.json.data.some((s) => s.title === title));
  });
});

describe('GET /api/submissions', () => {
  test('returns records newest first', async () => {
    await srv.request('POST', '/api/submissions', validBody({ title: 'Order A' }));
    await tick(5);
    await srv.request('POST', '/api/submissions', validBody({ title: 'Order B' }));
    const res = await srv.request('GET', '/api/submissions');
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
    const dates = res.json.data.map((s) => s.created_at);
    assert.deepEqual(dates, [...dates].sort().reverse());
    const titles = res.json.data.map((s) => s.title);
    assert.ok(titles.indexOf('Order B') < titles.indexOf('Order A'));
  });
});

describe('PATCH /api/submissions/:id/review', () => {
  const create = async (title) => (await srv.request('POST', '/api/submissions', validBody({ title }))).json.data;

  test('approves a submission and persists it', async () => {
    const s = await create('Approve me');
    await tick(5);
    const res = await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status: 'Approved' });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.status, 'Approved');
    assert.notEqual(res.json.data.updated_at, s.updated_at);
    const row = srv.db.prepare('SELECT status FROM submissions WHERE id = ?').get(s.id);
    assert.equal(row.status, 'Approved');
  });

  test('saves Changes Requested together with trimmed feedback', async () => {
    const s = await create('Change me');
    const res = await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status: 'Changes Requested', feedback: '  Add unit tests.  ' });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.status, 'Changes Requested');
    assert.equal(res.json.data.feedback, 'Add unit tests.');
    const row = srv.db.prepare('SELECT status, feedback FROM submissions WHERE id = ?').get(s.id);
    assert.deepEqual({ ...row }, { status: 'Changes Requested', feedback: 'Add unit tests.' });
  });

  test('rejects Changes Requested without feedback (400) and leaves the record untouched', async () => {
    const s = await create('No feedback');
    for (const feedback of [undefined, null, '', '   \n\t ']) {
      const res = await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status: 'Changes Requested', feedback });
      assert.equal(res.status, 400);
      assert.ok(res.json.error.details.feedback);
    }
    const row = srv.db.prepare('SELECT status, feedback FROM submissions WHERE id = ?').get(s.id);
    assert.deepEqual({ ...row }, { status: 'Pending', feedback: null });
  });

  test('rejects invalid status values (400)', async () => {
    const s = await create('Bad status');
    for (const status of ['Pending', 'approved', 'Rejected', '', undefined, 7]) {
      const res = await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status, feedback: 'x' });
      assert.equal(res.status, 400, `status ${JSON.stringify(status)}`);
      assert.ok(res.json.error.details.status);
    }
  });

  test('rejects invalid IDs (400) and unknown IDs (404)', async () => {
    for (const id of ['abc', '0', '-1', '1.5', '1;DROP', '99999999999999999999']) {
      const res = await srv.request('PATCH', `/api/submissions/${encodeURIComponent(id)}/review`, { status: 'Approved' });
      assert.equal(res.status, 400, `id ${id}`);
      assert.equal(res.json.success, false);
    }
    const missing = await srv.request('PATCH', '/api/submissions/999999/review', { status: 'Approved' });
    assert.equal(missing.status, 404);
  });

  test('a re-review can overwrite an earlier decision', async () => {
    const s = await create('Re-review');
    await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status: 'Changes Requested', feedback: 'Fix X' });
    const res = await srv.request('PATCH', `/api/submissions/${s.id}/review`, { status: 'Approved' });
    assert.equal(res.json.data.status, 'Approved');
    assert.equal(res.json.data.feedback, null, 'stale change-request feedback must be cleared on approval');
  });
});

describe('Centralized error handling', () => {
  test('malformed JSON → 400 JSON error', async () => {
    const res = await srv.request('POST', '/api/submissions', undefined, { raw: '{"title": ' });
    assert.equal(res.status, 400);
    assert.equal(res.json.success, false);
    assert.match(res.json.error.message, /malformed/i);
  });

  test('unknown API route → 404 JSON error', async () => {
    const res = await srv.request('GET', '/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.json.success, false);
  });

  test('wrong method on a known path → 404 JSON error', async () => {
    const res = await srv.request('DELETE', '/api/submissions/1');
    assert.equal(res.status, 404);
    assert.equal(res.json.success, false);
  });

  test('oversized body → 413 JSON error', async () => {
    const res = await srv.request('POST', '/api/submissions', validBody({ summary: 'x'.repeat(80000) }));
    assert.equal(res.status, 413);
    assert.equal(res.json.success, false);
  });

  test('non-object JSON bodies are validated, not crashed on', async () => {
    const res = await srv.request('POST', '/api/submissions', undefined, { raw: '"just a string"' });
    assert.ok([400].includes(res.status));
    assert.equal(res.json.success, false);
  });
});

describe('Frontend pages', () => {
  test('developer dashboard loads at /', async () => {
    const res = await srv.request('GET', '/');
    assert.equal(res.status, 200);
    assert.match(res.text, /Submit a deliverable/);
  });

  test('reviewer dashboard loads at /reviewer', async () => {
    const res = await srv.request('GET', '/reviewer');
    assert.equal(res.status, 200);
    assert.match(res.text, /Review submissions/);
  });

  test('static assets are served', async () => {
    for (const p of ['/css/styles.css', '/js/common.js', '/js/developer.js', '/js/reviewer.js']) {
      const res = await srv.request('GET', p);
      assert.equal(res.status, 200, p);
    }
  });
});
