'use strict';

const express = require('express');
const path = require('path');
const { createSubmissionsRouter } = require('./routes/submissions');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

/** Builds the Express app around an already-open database connection. */
function createApp(db, { publicDir }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));

  app.use('/api/submissions', createSubmissionsRouter(db));

  // Static frontend: / → developer dashboard, /reviewer → reviewer dashboard
  app.use(express.static(publicDir));
  app.get('/reviewer', (req, res) => res.sendFile(path.join(publicDir, 'reviewer.html')));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
