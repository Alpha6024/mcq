import crypto from 'node:crypto';
import express from 'express';
import { ObjectId } from 'mongodb';
import { isValidCollectionName, RESERVED_COLLECTIONS } from '../db/mongo.js';
import {
  ADMIN_COOKIE_NAME,
  createLoginRateLimiter,
  createRequireAdminMiddleware,
  createAdminSession,
  invalidateAdminSession,
  extractTokenFromRequest,
  getClientIp,
  verifyAdminPassword,
  logAdminAction,
} from '../utils/adminAuth.js';
import { validateImportQuestionsBatch } from '../utils/importValidator.js';
import { mapQuestionForManagement } from '../utils/questionMapper.js';
import { normalizeVisibility } from '../utils/bankAccess.js';
import {
  computeEffectiveActivityStatus,
  deleteSupabaseAuthUser,
  toPublicPlatformUser,
} from '../utils/supabaseAuth.js';
import { mapHistorySummary } from './api.js';

function setSessionCookie(res, token, expiresAt) {
  const maxAgeSec = Math.max(
    60,
    Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
  );
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

/**
 * Protected Admin API Router.
 * All endpoints (except POST /login) require a valid backend session.
 */
export function createAdminRouter({
  getDb,
  getCreditsCol,
  getCollection,
  getHistoryCol,
  getSessionsCol,
  getAuditCol,
  getPlatformUsersCol,
  deleteAuthUser = deleteSupabaseAuthUser,
  rateLimiter = createLoginRateLimiter(),
}) {
  const router = express.Router();
  const legacyRequireAdmin = createRequireAdminMiddleware(getSessionsCol);
  const requireAdmin = async (req, res, next) => {
    if (req.authUser?.role === 'ADMIN') {
      req.adminSession = {
        userId: req.authUser.userId,
        username: req.authUser.username,
        expiresAt: null,
      };
      return next();
    }

    // Intercept 401 when authenticated as a normal USER without admin cookie
    const fakeRes = {
      status(code) {
        this._status = code;
        return this;
      },
      json(body) {
        if (this._status === 401 && req.authUser) {
          return res.status(403).json({
            error: 'Forbidden: Administrator permissions required.',
          });
        }
        return res.status(this._status || 401).json(body);
      },
    };
    return legacyRequireAdmin(req, fakeRes, next);
  };

  // POST /api/admin/login
  router.post('/login', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rateStatus = rateLimiter.check(ip);
      if (!rateStatus.allowed) {
        await logAdminAction(getAuditCol, 'login_locked', { ip });
        return res.status(429).json({
          error: `Too many failed login attempts. Try again in ${rateStatus.retryAfterSeconds} seconds.`,
          retryAfterSeconds: rateStatus.retryAfterSeconds,
        });
      }

      const password = String(req.body?.password || '');
      if (!verifyAdminPassword(password)) {
        const failure = rateLimiter.recordFailure(ip);
        await logAdminAction(getAuditCol, 'login_failed', { ip, locked: failure.locked });

        if (failure.locked) {
          return res.status(429).json({
            error: `Too many failed login attempts. Locked for ${failure.retryAfterSeconds} seconds.`,
            retryAfterSeconds: failure.retryAfterSeconds,
          });
        }

        return res.status(401).json({
          error: `Invalid admin password. ${failure.remaining} attempt(s) remaining before temporary lockout.`,
          remainingAttempts: failure.remaining,
        });
      }

      rateLimiter.reset(ip);
      const sessionsCol = await getSessionsCol();
      const session = await createAdminSession(sessionsCol, {
        ip,
        userAgent: req.headers?.['user-agent'] || '',
      });

      setSessionCookie(res, session.token, session.expiresAt);
      await logAdminAction(getAuditCol, 'login_success', { ip });

      return res.json({
        authenticated: true,
        token: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/admin/logout
  router.post('/logout', async (req, res, next) => {
    try {
      const token = extractTokenFromRequest(req);
      if (token) {
        const sessionsCol = await getSessionsCol();
        await invalidateAdminSession(sessionsCol, token);
      }
      clearSessionCookie(res);
      await logAdminAction(getAuditCol, 'logout', { ip: getClientIp(req) });
      return res.json({ authenticated: false, loggedOut: true });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/session
  router.get('/session', requireAdmin, (req, res) => {
    res.json({
      authenticated: true,
      expiresAt: req.adminSession.expiresAt,
    });
  });

  // POST /api/admin/credits (Create a new question bank / credit)
  router.post('/credits', requireAdmin, async (req, res, next) => {
    try {
      const displayName = String(req.body?.displayName || '').trim();
      const collectionName = String(req.body?.collectionName || '').trim();
      const category = String(req.body?.category || 'General').trim() || 'General';
      const description = String(req.body?.description || '').trim();

      if (!displayName) {
        return res.status(400).json({ error: 'Credit display name is required.' });
      }
      if (!collectionName) {
        return res.status(400).json({ error: 'Collection name is required.' });
      }
      if (RESERVED_COLLECTIONS.has(collectionName) || collectionName.startsWith('system.')) {
        return res.status(400).json({
          error: `Collection name "${collectionName}" is reserved and cannot be used.`,
        });
      }
      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({
          error:
            'Collection name must start with a lowercase letter and contain only lowercase letters, numbers, and underscores (2-50 chars, no spaces).',
        });
      }

      const creditsCol = await getCreditsCol();
      const existing = await creditsCol.findOne({ collectionName });
      if (existing) {
        return res.status(409).json({
          error: `A credit with collection "${collectionName}" already exists.`,
        });
      }

      // Create the underlying MongoDB collection safely via driver
      if (getDb) {
        const db = await getDb();
        if (typeof db.listCollections === 'function' && typeof db.createCollection === 'function') {
          const existingCols = await db.listCollections({ name: collectionName }).toArray();
          if (existingCols.length === 0) {
            await db.createCollection(collectionName);
          }
        }
      }

      const now = new Date().toISOString();
      const visibility = normalizeVisibility(req.body?.visibility);
      const creditDoc = {
        bankId: crypto.randomUUID ? crypto.randomUUID() : `bank_${collectionName}`,
        collectionName,
        displayName,
        category,
        description,
        visibility,
        importMethod: 'manual',
        ownerUserId: req.authUser?.userId || 'system_admin',
        ownerUsername: req.authUser?.username || 'Platform Admin',
        questionCount: 0,
        createdAt: now,
        updatedAt: now,
        lastImportedAt: null,
      };

      await creditsCol.insertOne(creditDoc);
      await logAdminAction(getAuditCol, 'credit_created', {
        collectionName,
        displayName,
        category,
      });

      return res.status(201).json({
        credit: creditDoc,
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/admin/credits/:collectionName
  router.delete('/credits/:collectionName', requireAdmin, async (req, res, next) => {
    try {
      const collectionName = String(req.params.collectionName || '').trim();

      if (RESERVED_COLLECTIONS.has(collectionName) || collectionName.startsWith('system.')) {
        return res.status(403).json({
          error: `System collection "${collectionName}" cannot be deleted.`,
        });
      }
      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({ error: 'Invalid collectionName.' });
      }

      const creditsCol = await getCreditsCol();
      const existingMeta = await creditsCol.findOne({ collectionName });
      if (!existingMeta) {
        return res.status(404).json({ error: `Credit "${collectionName}" not found.` });
      }

      // Drop collection if it exists, then remove metadata entry (never touch test_history)
      const col = await getCollection(collectionName);
      if (typeof col.drop === 'function') {
        try {
          await col.drop();
        } catch (dropErr) {
          // Ignore NamespaceNotFound (code 26) if collection had 0 documents and was never materialized
          if (dropErr?.code !== 26 && !/ns not found/i.test(String(dropErr?.message || ''))) {
            throw dropErr;
          }
        }
      } else if (typeof col.deleteMany === 'function') {
        await col.deleteMany({});
      }

      await creditsCol.deleteOne({ collectionName });
      await logAdminAction(getAuditCol, 'credit_deleted', {
        collectionName,
        displayName: existingMeta.displayName,
        previousCount: existingMeta.questionCount || 0,
      });

      return res.json({
        deleted: true,
        collectionName,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/admin/credits/:collectionName/import
  router.post('/credits/:collectionName/import', requireAdmin, async (req, res, next) => {
    try {
      const collectionName = String(req.params.collectionName || '').trim();
      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({ error: 'Invalid or reserved collectionName.' });
      }

      const rawQuestions = req.body?.questions;
      const confirmAppend = Boolean(req.body?.confirmAppend);

      if (!Array.isArray(rawQuestions)) {
        return res.status(400).json({
          error: 'Import payload must provide a structured "questions" JSON array.',
        });
      }

      const creditsCol = await getCreditsCol();
      const creditMeta = await creditsCol.findOne({ collectionName });
      if (!creditMeta) {
        return res.status(404).json({
          error: `Credit "${collectionName}" does not exist. Create the credit first.`,
        });
      }

      const col = await getCollection(collectionName);
      const existingDocs = await col.find({}, { projection: { questionNumber: 1 } }).toArray();
      if (existingDocs.length > 0 && !confirmAppend) {
        return res.status(409).json({
          error: `Credit "${creditMeta.displayName}" already contains ${existingDocs.length} questions. Confirm to append new questions.`,
          requiresConfirmation: true,
          existingCount: existingDocs.length,
        });
      }

      const existingNumbers = new Set(existingDocs.map((d) => Number(d.questionNumber)));
      const validation = validateImportQuestionsBatch(rawQuestions, {
        collectionName,
        existingQuestionNumbers: existingNumbers,
      });

      if (!validation.valid) {
        return res.status(400).json({
          error: 'Import validation failed. Fix the listed errors and try again.',
          detectedCount: rawQuestions.length,
          insertedCount: 0,
          failedCount: validation.failedCount || rawQuestions.length,
          validationErrors: validation.errors,
        });
      }

      const insertRes = await col.insertMany(validation.validDocs, { ordered: true });
      const insertedCount =
        insertRes?.insertedCount ?? Object.keys(insertRes?.insertedIds || {}).length ?? validation.validDocs.length;
      const totalInCredit = await col.countDocuments({});
      const now = new Date().toISOString();

      await creditsCol.updateOne(
        { collectionName },
        {
          $set: {
            questionCount: totalInCredit,
            lastImportedAt: now,
            updatedAt: now,
          },
        }
      );

      await logAdminAction(getAuditCol, 'questions_imported', {
        collectionName,
        insertedCount,
        totalInCredit,
      });

      return res.status(201).json({
        detectedCount: rawQuestions.length,
        insertedCount,
        failedCount: 0,
        totalInCredit,
        validationErrors: [],
        importedAt: now,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/credits/:collectionName/questions (Admin: includes answer keys!)
  router.get('/credits/:collectionName/questions', requireAdmin, async (req, res, next) => {
    try {
      const collectionName = String(req.params.collectionName || '').trim();
      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({ error: 'Invalid collectionName.' });
      }

      const creditsCol = await getCreditsCol();
      const creditMeta = await creditsCol.findOne({ collectionName });
      if (!creditMeta) {
        return res.status(404).json({ error: `Credit "${collectionName}" not found.` });
      }

      const col = await getCollection(collectionName);
      const docs = await col.find({}).sort({ questionNumber: 1, _id: 1 }).toArray();
      const questions = docs.map((doc) => mapQuestionForManagement(doc, creditMeta));

      return res.json({
        credit: creditMeta,
        total: questions.length,
        questions,
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/admin/credits/:collectionName/questions/:questionNumber
  router.delete(
    '/credits/:collectionName/questions/:questionNumber',
    requireAdmin,
    async (req, res, next) => {
      try {
        const collectionName = String(req.params.collectionName || '').trim();
        const questionNumber = Number(req.params.questionNumber);
        const questionIdParam = req.query.id ? String(req.query.id).trim() : '';

        if (!isValidCollectionName(collectionName)) {
          return res.status(400).json({ error: 'Invalid collectionName.' });
        }
        if (!Number.isInteger(questionNumber) || questionNumber <= 0) {
          return res.status(400).json({ error: 'Valid positive questionNumber is required.' });
        }

        const creditsCol = await getCreditsCol();
        const creditMeta = await creditsCol.findOne({ collectionName });
        if (!creditMeta) {
          return res.status(404).json({ error: `Credit "${collectionName}" not found.` });
        }

        const col = await getCollection(collectionName);
        let filter = { questionNumber };
        if (questionIdParam) {
          const mongoId =
            ObjectId.isValid(questionIdParam) && String(new ObjectId(questionIdParam)) === questionIdParam
              ? new ObjectId(questionIdParam)
              : questionIdParam;
          filter = { _id: mongoId, questionNumber };
        }

        const delRes = await col.deleteOne(filter);
        if ((delRes?.deletedCount || 0) === 0) {
          return res.status(404).json({
            error: `Question ${questionNumber} was not found in "${collectionName}".`,
          });
        }

        const remainingCount = await col.countDocuments({});
        const now = new Date().toISOString();
        await creditsCol.updateOne(
          { collectionName },
          { $set: { questionCount: remainingCount, updatedAt: now } }
        );

        await logAdminAction(getAuditCol, 'question_deleted', {
          collectionName,
          questionNumber,
          questionId: questionIdParam || null,
          remainingCount,
        });

        return res.json({
          deleted: true,
          collectionName,
          questionNumber,
          remainingCount,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // GET /api/admin/test-history (all users' history with optional filters by userName, credit, dateFrom, dateTo)
  router.get('/test-history', requireAdmin, async (req, res, next) => {
    try {
      const userNameFilter = String(req.query.userName || '').trim().toLowerCase();
      const creditFilter = String(req.query.credit || '').trim().toLowerCase();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();

      const historyCol = await getHistoryCol();
      const docs = await historyCol
        .find({}, { projection: { resultsSnapshot: 0 } })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();

      const allMapped = docs.map(mapHistorySummary);

      const filtered = allMapped.filter((item) => {
        if (userNameFilter) {
          const name = String(item.userName || 'Legacy / Unknown User').toLowerCase();
          if (!name.includes(userNameFilter)) return false;
        }

        if (creditFilter && creditFilter !== 'all') {
          const matchesCredit =
            String(item.collectionName || '').toLowerCase() === creditFilter ||
            (item.collectionNames || []).some((c) => c.toLowerCase() === creditFilter) ||
            String(item.creditName || '').toLowerCase().includes(creditFilter) ||
            String(item.modeLabel || '').toLowerCase().includes(creditFilter) ||
            (item.creditId != null && `credit_${item.creditId}` === creditFilter);
          if (!matchesCredit) return false;
        }

        if (dateFrom) {
          const itemDay = String(item.createdAt || '').slice(0, 10);
          if (!itemDay || itemDay < dateFrom) return false;
        }

        if (dateTo) {
          const itemDay = String(item.createdAt || '').slice(0, 10);
          if (!itemDay || itemDay > dateTo) return false;
        }

        return true;
      });

      const distinctUsers = Array.from(
        new Set(allMapped.map((i) => i.userName || 'Legacy / Unknown User'))
      ).sort();

      return res.json({
        total: filtered.length,
        totalAll: allMapped.length,
        distinctUsers,
        history: filtered,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/test-history/:id
  router.get('/test-history/:id', requireAdmin, async (req, res, next) => {
    try {
      const rawId = String(req.params.id || '');
      if (!ObjectId.isValid(rawId)) {
        return res.status(400).json({ error: 'Invalid test history ID.' });
      }

      const historyCol = await getHistoryCol();
      const doc = await historyCol.findOne({ _id: new ObjectId(rawId) });
      if (!doc) {
        return res.status(404).json({ error: 'Test attempt not found.' });
      }

      return res.json({
        attempt: mapHistorySummary(doc),
        evaluation: doc.resultsSnapshot || null,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/banks - All question banks across all owners (PUBLIC + PRIVATE)
  router.get('/banks', requireAdmin, async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const ownerFilter = String(req.query.owner || '').trim().toLowerCase();
      const visibilityFilter = String(req.query.visibility || 'ALL').trim().toUpperCase();

      const creditsCol = await getCreditsCol();
      const allMeta = await creditsCol.find({}).toArray();

      const enriched = await Promise.all(
        allMeta.map(async (meta) => {
          let count = Number(meta.questionCount) || 0;
          if (isValidCollectionName(meta.collectionName)) {
            const col = await getCollection(meta.collectionName);
            count = await col.countDocuments({});
          }
          return {
            bankId: meta.bankId || `bank_${meta.collectionName}`,
            collectionName: meta.collectionName,
            displayName: meta.displayName || meta.collectionName,
            category: meta.category || 'General',
            description: meta.description || '',
            visibility: normalizeVisibility(meta.visibility),
            importMethod: meta.importMethod || 'manual',
            ownerUserId: meta.ownerUserId || 'system_admin',
            ownerUsername: meta.ownerUsername || 'Platform Admin',
            questionCount: count,
            createdAt: meta.createdAt || null,
            updatedAt: meta.updatedAt || meta.createdAt || null,
            lastImportedAt: meta.lastImportedAt || null,
          };
        })
      );

      const filtered = enriched
        .filter((bank) => {
          if (visibilityFilter !== 'ALL' && bank.visibility !== visibilityFilter) {
            return false;
          }
          if (
            ownerFilter &&
            !String(bank.ownerUsername || '').toLowerCase().includes(ownerFilter) &&
            !String(bank.ownerUserId || '').toLowerCase().includes(ownerFilter)
          ) {
            return false;
          }
          if (q) {
            const haystack = `${bank.displayName} ${bank.category} ${bank.description} ${bank.ownerUsername} ${bank.collectionName}`.toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      return res.json({
        total: filtered.length,
        totalAll: enriched.length,
        banks: filtered,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/users - List all registered platform users + bank counts + presence
  router.get('/users', requireAdmin, async (_req, res, next) => {
    try {
      if (!getPlatformUsersCol) {
        return res.json({
          total: 0,
          summary: { totalRegistered: 0, onlineCount: 0, idleCount: 0, offlineCount: 0 },
          users: [],
        });
      }

      const [platformUsersCol, creditsCol] = await Promise.all([
        getPlatformUsersCol(),
        getCreditsCol(),
      ]);

      const [userDocs, bankDocs] = await Promise.all([
        platformUsersCol.find({}).sort({ createdAt: -1 }).toArray(),
        creditsCol.find({}).toArray(),
      ]);

      const bankCountsByOwner = new Map();
      for (const b of bankDocs) {
        const ownerId = b.ownerUserId || 'system_admin';
        bankCountsByOwner.set(ownerId, (bankCountsByOwner.get(ownerId) || 0) + 1);
      }

      const nowMs = Date.now();
      let onlineCount = 0;
      let idleCount = 0;
      let offlineCount = 0;

      const users = userDocs.map((u) => {
        const pub = toPublicPlatformUser(u, nowMs);
        if (pub.activityStatus === 'online') onlineCount += 1;
        else if (pub.activityStatus === 'idle') idleCount += 1;
        else offlineCount += 1;

        return {
          ...pub,
          bankCount: bankCountsByOwner.get(pub.userId) || 0,
        };
      });

      return res.json({
        total: users.length,
        summary: {
          totalRegistered: users.length,
          onlineCount,
          idleCount,
          offlineCount,
          currentlyActive: onlineCount + idleCount,
        },
        users,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/users/:userId - Inspect individual user account + their banks + attempt count
  router.get('/users/:userId', requireAdmin, async (req, res, next) => {
    try {
      if (!getPlatformUsersCol) {
        return res.status(404).json({ error: 'User store unavailable.' });
      }
      const userId = String(req.params.userId || '').trim();
      const [platformUsersCol, creditsCol, historyCol] = await Promise.all([
        getPlatformUsersCol(),
        getCreditsCol(),
        getHistoryCol(),
      ]);

      const userDoc = await platformUsersCol.findOne({ userId });
      if (!userDoc) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      const [userBanks, attemptCount] = await Promise.all([
        creditsCol.find({ ownerUserId: userId }).toArray(),
        historyCol.countDocuments({ userId }),
      ]);

      return res.json({
        user: {
          ...toPublicPlatformUser(userDoc),
          bankCount: userBanks.length,
          attemptCount,
        },
        banks: userBanks.map((b) => ({
          collectionName: b.collectionName,
          displayName: b.displayName,
          category: b.category || 'General',
          visibility: normalizeVisibility(b.visibility),
          questionCount: Number(b.questionCount) || 0,
          createdAt: b.createdAt || null,
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/admin/users/:userId - Remove user account (and owned banks) safely
  router.delete('/users/:userId', requireAdmin, async (req, res, next) => {
    try {
      if (!getPlatformUsersCol) {
        return res.status(404).json({ error: 'User store unavailable.' });
      }
      const userId = String(req.params.userId || '').trim();
      if (!userId) {
        return res.status(400).json({ error: 'userId is required.' });
      }

      if (req.adminSession?.userId && req.adminSession.userId === userId) {
        return res.status(400).json({
          error: 'You cannot delete your own currently active administrator account.',
        });
      }

      const [platformUsersCol, creditsCol] = await Promise.all([
        getPlatformUsersCol(),
        getCreditsCol(),
      ]);

      const userDoc = await platformUsersCol.findOne({ userId });
      if (!userDoc) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      // Delete user's owned question bank collections and metadata (never touch test_history)
      const ownedBanks = await creditsCol.find({ ownerUserId: userId }).toArray();
      let deletedBanksCount = 0;
      for (const bank of ownedBanks) {
        if (!isValidCollectionName(bank.collectionName)) continue;
        const col = await getCollection(bank.collectionName);
        if (typeof col.drop === 'function') {
          try {
            await col.drop();
          } catch (dropErr) {
            if (dropErr?.code !== 26 && !/ns not found/i.test(String(dropErr?.message || ''))) {
              throw dropErr;
            }
          }
        } else if (typeof col.deleteMany === 'function') {
          await col.deleteMany({});
        }
        await creditsCol.deleteOne({ collectionName: bank.collectionName });
        deletedBanksCount += 1;
      }

      try {
        await deleteAuthUser(userId);
      } catch (supaErr) {
        console.warn('Supabase Auth delete warning:', supaErr?.message);
      }

      await platformUsersCol.deleteOne({ userId });
      await logAdminAction(getAuditCol, 'user_deleted', {
        targetUserId: userId,
        targetUsername: userDoc.username,
        deletedBanksCount,
      });

      return res.json({
        deleted: true,
        userId,
        deletedBanksCount,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/admin/presence - Live active user counts and active users snapshot
  router.get('/presence', requireAdmin, async (_req, res, next) => {
    try {
      if (!getPlatformUsersCol) {
        return res.json({
          totalRegistered: 0,
          currentlyActive: 0,
          onlineCount: 0,
          idleCount: 0,
          offlineCount: 0,
          activeUsers: [],
          timestamp: new Date().toISOString(),
        });
      }

      const platformUsersCol = await getPlatformUsersCol();
      const userDocs = await platformUsersCol.find({}).toArray();
      const nowMs = Date.now();

      const activeUsers = [];
      let onlineCount = 0;
      let idleCount = 0;
      let offlineCount = 0;

      for (const doc of userDocs) {
        const status = computeEffectiveActivityStatus(doc, nowMs);
        if (status === 'online') onlineCount += 1;
        else if (status === 'idle') idleCount += 1;
        else offlineCount += 1;

        if (status !== 'offline') {
          activeUsers.push({
            userId: doc.userId,
            username: doc.username,
            email: doc.email,
            role: doc.role === 'ADMIN' ? 'ADMIN' : 'USER',
            activityStatus: status,
            currentActivity: doc.currentActivity || 'Active',
            lastActiveAt: doc.lastActiveAt || null,
          });
        }
      }

      activeUsers.sort((a, b) => new Date(b.lastActiveAt || 0) - new Date(a.lastActiveAt || 0));

      return res.json({
        totalRegistered: userDocs.length,
        currentlyActive: onlineCount + idleCount,
        onlineCount,
        idleCount,
        offlineCount,
        activeUsers,
        timestamp: new Date(nowMs).toISOString(),
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
