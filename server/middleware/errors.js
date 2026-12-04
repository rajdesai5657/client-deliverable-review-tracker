'use strict';

/** Error carrying an HTTP status code and optional per-field details. */
class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
  }
  return next(new ApiError(404, 'Page not found.'));
}

// Centralized error handler: every failure becomes a consistent JSON body.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || 500;
  let message = err.message;

  if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body contains malformed JSON.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large.';
  } else if (!(err instanceof ApiError) && status >= 500) {
    console.error('[error]', err);
    message = 'Internal server error.';
  }

  const error = { message };
  if (err.details) error.details = err.details;
  res.status(status).json({ success: false, error });
}

module.exports = { ApiError, ok, notFoundHandler, errorHandler };
