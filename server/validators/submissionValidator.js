'use strict';

const { STATUS } = require('../db/database');

const LIMITS = Object.freeze({
  TITLE_MAX: 120,
  SUMMARY_MAX: 1000,
  FEEDBACK_MAX: 1000,
});

// https://github.com/<owner>/<repo> (optional .git suffix and trailing slash)
const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

const isString = (v) => typeof v === 'string';

function validateGithubUrl(value) {
  if (!isString(value) || value.trim() === '') {
    return { error: 'GitHub repository URL is required.' };
  }
  const raw = value.trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { error: 'Enter a valid GitHub repository URL, e.g. https://github.com/owner/repo.' };
  }

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  const owner = segments[0];
  const repo = segments[1] ? segments[1].replace(/\.git$/i, '') : '';

  const valid =
    url.protocol === 'https:' &&
    (host === 'github.com' || host === 'www.github.com') &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    segments.length === 2 &&
    OWNER_RE.test(owner) &&
    REPO_RE.test(repo) &&
    repo !== '.' &&
    repo !== '..';

  if (!valid) {
    return { error: 'Enter a valid GitHub repository URL, e.g. https://github.com/owner/repo.' };
  }
  return { value: `https://github.com/${owner}/${segments[1]}` };
}

/** Validates the POST /api/submissions body. Returns { errors, value }. */
function validateCreateSubmission(body) {
  const errors = {};
  const input = body && typeof body === 'object' ? body : {};

  const title = isString(input.title) ? input.title.trim() : '';
  if (!title) errors.title = 'Project title is required.';
  else if (title.length > LIMITS.TITLE_MAX)
    errors.title = `Project title must be ${LIMITS.TITLE_MAX} characters or fewer.`;

  const summary = isString(input.summary) ? input.summary.trim() : '';
  if (!summary) errors.summary = 'Project summary is required.';
  else if (summary.length > LIMITS.SUMMARY_MAX)
    errors.summary = `Project summary must be ${LIMITS.SUMMARY_MAX} characters or fewer.`;

  const github = validateGithubUrl(input.github_url);
  if (github.error) errors.github_url = github.error;

  return {
    errors,
    value: { title, summary, github_url: github.value },
  };
}

/** Validates the :id route parameter. Accepts positive integers only. */
function validateId(param) {
  if (!/^[1-9]\d{0,14}$/.test(String(param))) {
    return { error: 'Submission ID must be a positive integer.' };
  }
  return { value: Number(param) };
}

/** Validates the PATCH /api/submissions/:id/review body. */
function validateReview(body) {
  const errors = {};
  const input = body && typeof body === 'object' ? body : {};

  const status = input.status;
  if (status !== STATUS.APPROVED && status !== STATUS.CHANGES_REQUESTED) {
    errors.status = `Status must be "${STATUS.APPROVED}" or "${STATUS.CHANGES_REQUESTED}".`;
  }

  if (input.feedback !== undefined && input.feedback !== null && !isString(input.feedback)) {
    errors.feedback = 'Feedback must be text.';
  }
  const feedback = isString(input.feedback) ? input.feedback.trim() : '';

  if (status === STATUS.CHANGES_REQUESTED && !feedback && !errors.feedback) {
    errors.feedback = 'Feedback is required when requesting changes.';
  }
  if (feedback.length > LIMITS.FEEDBACK_MAX) {
    errors.feedback = `Feedback must be ${LIMITS.FEEDBACK_MAX} characters or fewer.`;
  }

  return { errors, value: { status, feedback: feedback || null } };
}

module.exports = {
  LIMITS,
  validateGithubUrl,
  validateCreateSubmission,
  validateId,
  validateReview,
};
