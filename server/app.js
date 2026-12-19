import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  connectToDatabase,
  getCreditsMetaCollection,
  getCreditQuestionsCollection,
  getTestHistoryCollection,
  getAdminSessionsCollection,
  getAdminAuditCollection,
  getUsersCollection,
  getUserSessionsCollection,
  getPlatformUsersCollection,
  getAdminGrantsCollection,
  getAnnouncementsCollection,
} from './db/mongo.js';
import { createApiRouter } from './routes/api.js';
import { createAdminRouter } from './routes/admin.js';
import { createUserRouter } from './routes/user.js';
import { createAuthRouter } from './routes/auth.js';
import { createBanksRouter } from './routes/banks.js';
import { createLoginRateLimiter } from './utils/adminAuth.js';
import {
  createOptionalSupabaseAuth,
  createRequireSupabaseAuth,
  defaultVerifySupabaseToken,
} from './utils/supabaseAuth.js';
import { getSupabaseConfig } from './config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Create the Express application. Supports dependency injection for testing.
 */
export function createApp({
  getDb = connectToDatabase,
  getCreditsCol = getCreditsMetaCollection,
  getCollection = getCreditQuestionsCollection,
  getHistoryCol = getTestHistoryCollection,
  getSessionsCol = getAdminSessionsCollection,
  getAuditCol = getAdminAuditCollection,
  getUsersCol = getUsersCollection,
  getUserSessionsCol = getUserSessionsCollection,
  getPlatformUsersCol = getPlatformUsersCollection,
  getAdminGrantsCol = getAdminGrantsCollection,
  getAnnouncementsCol = getAnnouncementsCollection,
  verifyAccessToken = defaultVerifySupabaseToken,
  extractPdfWithGrok,
  uploadToImgbb,
  getAuthPublicConfig = () => {
    const cfg = getSupabaseConfig();
    return {
      supabaseUrl: cfg.url,
      supabaseAnonKey: cfg.anonKey,
      bootstrapAdminEmail: cfg.bootstrapAdminEmail,
    };
  },
  rateLimiter = createLoginRateLimiter(),
  serveStatic = true,
} = {}) {
  const app = express();

  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '5mb' }));

  const getBootstrapAdminEmail = () => getAuthPublicConfig().bootstrapAdminEmail || '';

  const optionalAuth = createOptionalSupabaseAuth({
    getPlatformUsersCol,
    verifyAccessToken,
    getBootstrapAdminEmail,
  });

  const requireAuth = createRequireSupabaseAuth({
    getPlatformUsersCol,
    verifyAccessToken,
    getBootstrapAdminEmail,
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      getPlatformUsersCol,
      verifyAccessToken,
      getAuthPublicConfig,
    })
  );

  app.use(
    '/api/banks',
    createBanksRouter({
      getDb,
      getCreditsCol,
      getCollection,
      requireAuth,
      ...(extractPdfWithGrok ? { extractPdfWithGrok } : {}),
    })
  );

  app.use(
    '/api/user',
    createUserRouter({
      getUsersCol,
      getUserSessionsCol,
    })
  );

  app.use(
    '/api/admin',
    optionalAuth,
    createAdminRouter({
      getDb,
      getCreditsCol,
      getCollection,
      getHistoryCol,
      getSessionsCol,
      getAuditCol,
      getPlatformUsersCol,
      getAdminGrantsCol,
      getAnnouncementsCol,
      verifyAccessToken,
      ...(uploadToImgbb ? { uploadToImgbb } : {}),
      rateLimiter,
    })
  );

  app.use(
    '/api',
    optionalAuth,
    createApiRouter({
      getCreditsCol,
      getCollection,
      getHistoryCol,
      getUserSessionsCol,
      getAnnouncementsCol,
    })
  );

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
