'use strict';

const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

module.exports = {
  ROOT_DIR,
  PORT: Number(process.env.PORT) || 3000,
  DB_PATH: process.env.DB_PATH
    ? path.resolve(ROOT_DIR, process.env.DB_PATH)
    : path.join(ROOT_DIR, 'database', 'submissions.db'),
  PUBLIC_DIR: path.join(ROOT_DIR, 'public'),
};
