'use strict';

const { STATUS } = require('./database');

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();

const SAMPLE_SUBMISSIONS = [
  {
    title: 'Customer Portal Redesign',
    github_url: 'https://github.com/acme-studio/customer-portal',
    summary:
      'Responsive redesign of the customer self-service portal with a new invoice view, ticket history and a refreshed navigation.',
    status: STATUS.PENDING,
    feedback: null,
    created_at: daysAgo(1),
    updated_at: daysAgo(1),
  },
  {
    title: 'Inventory Sync Service',
    github_url: 'https://github.com/acme-studio/inventory-sync',
    summary:
      'Node.js worker that syncs warehouse stock levels to the storefront every five minutes, with retry and alerting on failure.',
    status: STATUS.APPROVED,
    feedback: 'Clean architecture and good test coverage. Approved for release.',
    created_at: daysAgo(6),
    updated_at: daysAgo(4),
  },
  {
    title: 'Mobile Checkout API',
    github_url: 'https://github.com/acme-studio/mobile-checkout-api',
    summary:
      'REST API powering the mobile checkout flow: cart validation, coupon handling and payment intent creation.',
    status: STATUS.CHANGES_REQUESTED,
    feedback:
      'Please add rate limiting to the coupon endpoint and document the error codes in the README before resubmitting.',
    created_at: daysAgo(9),
    updated_at: daysAgo(7),
  },
];

/**
 * Inserts demo data ONLY when the table is completely empty, so existing
 * user data is never overwritten or duplicated on restart.
 * Returns the number of rows inserted.
 */
function seedIfEmpty(db) {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM submissions').get();
  if (count > 0) return 0;

  const insert = db.prepare(
    `INSERT INTO submissions (title, github_url, summary, status, feedback, created_at, updated_at)
     VALUES (@title, @github_url, @summary, @status, @feedback, @created_at, @updated_at)`
  );
  db.transaction((rows) => rows.forEach((row) => insert.run(row)))(SAMPLE_SUBMISSIONS);
  return SAMPLE_SUBMISSIONS.length;
}

module.exports = { seedIfEmpty, SAMPLE_SUBMISSIONS };
