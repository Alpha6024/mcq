import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getQuestionsCollection, getTestHistoryCollection } from './db/mongo.js';
import { createApiRouter } from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Create the Express application. Supports dependency injection for testing.
 */
export function createApp({
  getQuestionsCol = getQuestionsCollection,
  getHistoryCol = getTestHistoryCollection,
  serveStatic = true,
} = {}) {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', createApiRouter({ getQuestionsCol, getHistoryCol }));

  // Handle unmatched API routes cleanly
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built frontend in production if dist/ exists
  if (serveStatic) {
    const distDir = path.resolve(__dirname, '../dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error handler (never expose credentials or raw connection strings)
  app.use((err, _req, res, _next) => {
    const msg = String(err?.message || 'Internal server error');
    const isMongoConnError =
      err?.name?.startsWith('Mongo') ||
      /MONGODB_URI|topology|Server selection timed out|ECONNREFUSED|ENOTFOUND/i.test(msg);

    if (isMongoConnError) {
      return res.status(503).json({
        error: 'Database service unavailable. Verify MongoDB Atlas connection and network access.',
      });
    }

    return res.status(err?.statusCode || 500).json({
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}
