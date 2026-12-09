import express from 'express';
import {
  clearUserSessionCookie,
  createUserSession,
  extractUserTokenFromRequest,
  generateUserId,
  invalidateUserSession,
  resolveAuthenticatedUser,
  setUserSessionCookie,
} from '../utils/userAuth.js';

/**
 * Test-taker profile & persistent HttpOnly cookie session routes.
 * Completely separate from Admin authentication.
 */
export function createUserRouter({ getUsersCol, getUserSessionsCol }) {
  const router = express.Router();

  // GET /api/user/session - Check active test-taker session
  router.get('/session', async (req, res, next) => {
    try {
      const session = await resolveAuthenticatedUser(req, getUserSessionsCol);
      if (!session) {
        if (extractUserTokenFromRequest(req)) {
          clearUserSessionCookie(req, res);
        }
        return res.json({ authenticated: false, user: null });
      }

      return res.json({
        authenticated: true,
        user: {
          userId: session.userId,
          fullName: session.fullName,
        },
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/user/session - Create profile in MongoDB and issue HttpOnly persistent cookie
  router.post('/session', async (req, res, next) => {
    try {
      const rawName = String(req.body?.fullName || '').replace(/\s+/g, ' ').trim();
      if (rawName.length < 2 || rawName.length > 80) {
        return res.status(400).json({
          error: 'Please enter your full name (2 to 80 characters).',
        });
      }

      const normalizedName = rawName.toLowerCase();
      const usersCol = await getUsersCol();
      const userSessionsCol = await getUserSessionsCol();

      // Invalidate any previous cookie session before starting a new one
      const prevToken = extractUserTokenFromRequest(req);
      if (prevToken) {
        await invalidateUserSession(userSessionsCol, prevToken);
      }

      const now = new Date().toISOString();
      const userId = generateUserId();
      const userDoc = {
        userId,
        fullName: rawName,
        normalizedName,
        createdAt: now,
        updatedAt: now,
      };
      await usersCol.insertOne(userDoc);

      const session = await createUserSession(userSessionsCol, {
        userId: userDoc.userId,
        fullName: userDoc.fullName,
        userAgent: req.headers?.['user-agent'] || '',
      });

      setUserSessionCookie(req, res, session.token, session.expiresAt);

      return res.status(201).json({
        authenticated: true,
        user: {
          userId: userDoc.userId,
          fullName: userDoc.fullName,
        },
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/user/logout - Switch User / invalidate persistent session
  router.post('/logout', async (req, res, next) => {
    try {
      const token = extractUserTokenFromRequest(req);
      if (token) {
        const userSessionsCol = await getUserSessionsCol();
        await invalidateUserSession(userSessionsCol, token);
      }
      clearUserSessionCookie(req, res);
      return res.json({ authenticated: false, user: null });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
