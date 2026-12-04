'use strict';

const express = require('express');
const { STATUS } = require('../db/database');
const { ApiError, ok } = require('../middleware/errors');
const {
  validateCreateSubmission,
  validateId,
  validateReview,
} = require('../validators/submissionValidator');

// An identical submission repeated within this window is treated as an
// accidental double-click and rejected (server-side safety net for the UI lock).
const DUPLICATE_WINDOW_MS = 10 * 1000;

function createSubmissionsRouter(db) {
  const router = express.Router();

  const insertStmt = db.prepare(
    `INSERT INTO submissions (title, github_url, summary, status, feedback, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?, ?)`
  );
  const byIdStmt = db.prepare('SELECT * FROM submissions WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM submissions ORDER BY created_at DESC, id DESC');
  const recentDuplicateStmt = db.prepare(
    `SELECT id FROM submissions
     WHERE title = ? AND github_url = ? AND summary = ? AND created_at >= ?
     LIMIT 1`
  );
  const reviewStmt = db.prepare(
    'UPDATE submissions SET status = ?, feedback = ?, updated_at = ? WHERE id = ?'
  );

  // POST /api/submissions — create a submission (status always starts Pending)
  router.post('/', (req, res) => {
    const { errors, value } = validateCreateSubmission(req.body);
    if (Object.keys(errors).length) {
      throw new ApiError(400, 'Validation failed.', errors);
    }

    const now = new Date();
    const since = new Date(now.getTime() - DUPLICATE_WINDOW_MS).toISOString();
    if (recentDuplicateStmt.get(value.title, value.github_url, value.summary, since)) {
      throw new ApiError(409, 'This submission was already received a moment ago.');
    }

    const timestamp = now.toISOString();
    const { lastInsertRowid } = insertStmt.run(
      value.title,
      value.github_url,
      value.summary,
      STATUS.PENDING,
      timestamp,
      timestamp
    );
    ok(res, byIdStmt.get(lastInsertRowid), 201);
  });

  // GET /api/submissions — all submissions, newest first
  router.get('/', (req, res) => {
    ok(res, listStmt.all());
  });

  // PATCH /api/submissions/:id/review — approve or request changes
  router.patch('/:id/review', (req, res) => {
    const id = validateId(req.params.id);
    if (id.error) throw new ApiError(400, id.error);

    const { errors, value } = validateReview(req.body);
    if (Object.keys(errors).length) {
      throw new ApiError(400, 'Validation failed.', errors);
    }

    if (!byIdStmt.get(id.value)) {
      throw new ApiError(404, `Submission ${id.value} not found.`);
    }

    reviewStmt.run(value.status, value.feedback, new Date().toISOString(), id.value);
    ok(res, byIdStmt.get(id.value));
  });

  return router;
}

module.exports = { createSubmissionsRouter };
