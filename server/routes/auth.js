import express from 'express';
import { getSupabaseConfig } from '../config/env.js';
import {
  createOptionalSupabaseAuth,
  createRequireSupabaseAuth,
  defaultVerifySupabaseToken,
  extractBearerToken,
  syncPlatformUser,
  toPublicPlatformUser,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../utils/supabaseAuth.js';

export function createAuthRouter({
  getPlatformUsersCol,
  verifyAccessToken = defaultVerifySupabaseToken,
  getAuthPublicConfig = () => {
    const cfg = getSupabaseConfig();
    return {
      supabaseUrl: cfg.url,
      supabaseAnonKey: cfg.anonKey,
      bootstrapAdminEmail: cfg.bootstrapAdminEmail,
    };
  },
}) {
  const router = express.Router();

  const getBootstrapEmail = () => getAuthPublicConfig().bootstrapAdminEmail || '';

  const requireAuth = createRequireSupabaseAuth({
    getPlatformUsersCol,
    verifyAccessToken,
    getBootstrapAdminEmail: getBootstrapEmail,
  });

  const optionalAuth = createOptionalSupabaseAuth({
    getPlatformUsersCol,
    verifyAccessToken,
    getBootstrapAdminEmail: getBootstrapEmail,
  });

  // GET /api/auth/config - Safe public Supabase parameters only (NEVER serviceRoleKey)
  router.get('/config', (_req, res) => {
    const cfg = getAuthPublicConfig();
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      return res.status(503).json({
        configured: false,
        error: 'Supabase authentication is not configured on the backend.',
      });
    }
    return res.json({
      configured: true,
      supabaseUrl: cfg.supabaseUrl,
      supabaseAnonKey: cfg.supabaseAnonKey,
      googleEnabled: true,
    });
  });

  // POST /api/auth/check-registration - Pre-validate username/email uniqueness before Supabase signup
  router.post('/check-registration', async (req, res, next) => {
    try {
      const username = String(req.body?.username || '').trim();
      const email = String(req.body?.email || '').trim();
      const password = req.body?.password;

      const usernameErr = validateUsername(username);
      if (usernameErr) {
        return res.status(400).json({ error: usernameErr, field: 'username' });
      }

      const emailErr = validateEmail(email);
      if (emailErr) {
        return res.status(400).json({ error: emailErr, field: 'email' });
      }

      if (password !== undefined) {
        const pwdErr = validatePassword(password);
        if (pwdErr) {
          return res.status(400).json({ error: pwdErr, field: 'password' });
        }
      }

      const platformUsersCol = await getPlatformUsersCol();

      const existingUsername = await platformUsersCol.findOne({
        usernameLower: username.toLowerCase(),
      });
      if (existingUsername) {
        return res.status(409).json({
          available: false,
          field: 'username',
          error: 'This username is already taken. Please choose another.',
        });
      }

      const existingEmail = await platformUsersCol.findOne({
        emailLower: email.toLowerCase(),
      });
      if (existingEmail) {
        return res.status(409).json({
          available: false,
          field: 'email',
          error: 'An account with this email already exists.',
        });
      }

      return res.json({ available: true });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/auth/sync - Verify Supabase token and create/update MongoDB platform user
  router.post('/sync', async (req, res, next) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Bearer access token is required.' });
      }

      const supabaseUser = await verifyAccessToken(token);
      if (!supabaseUser) {
        return res.status(401).json({ error: 'Invalid or expired authentication token.' });
      }

      const requestedUsername = String(req.body?.username || '').trim();
      const platformUsersCol = await getPlatformUsersCol();
      const user = await syncPlatformUser({
        supabaseUser,
        platformUsersCol,
        requestedUsername,
        bootstrapAdminEmail: getBootstrapEmail(),
      });

      return res.json({ authenticated: true, user });
    } catch (err) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return next(err);
    }
  });

  // GET /api/auth/me - Resolve current authenticated user with authoritative DB role
  router.get('/me', requireAuth, (req, res) => {
    return res.json({
      authenticated: true,
      user: req.authUser,
    });
  });

  // PATCH /api/auth/profile - Allow authenticated user to change username (uniqueness enforced)
  router.patch('/profile', requireAuth, async (req, res, next) => {
    try {
      const nextUsername = String(req.body?.username || '').trim();
      const usernameErr = validateUsername(nextUsername);
      if (usernameErr) {
        return res.status(400).json({ error: usernameErr });
      }

      const platformUsersCol = await getPlatformUsersCol();
      const existingConflict = await platformUsersCol.findOne({
        usernameLower: nextUsername.toLowerCase(),
      });
      if (existingConflict && existingConflict.userId !== req.authUser.userId) {
        return res.status(409).json({ error: 'This username is already taken.' });
      }

      const now = new Date().toISOString();
      await platformUsersCol.updateOne(
        { userId: req.authUser.userId },
        {
          $set: {
            username: nextUsername,
            usernameLower: nextUsername.toLowerCase(),
            updatedAt: now,
          },
        }
      );

      const updated = await platformUsersCol.findOne({ userId: req.authUser.userId });
      return res.json({
        user: toPublicPlatformUser(updated),
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/auth/heartbeat - Real-time presence heartbeat with activity status
  router.post('/heartbeat', requireAuth, async (req, res, next) => {
    try {
      const rawStatus = String(req.body?.status || 'online').toLowerCase();
      const status =
        rawStatus === 'offline' ? 'offline' : rawStatus === 'idle' ? 'idle' : 'online';
      const currentActivity = String(req.body?.activity || '')
        .trim()
        .slice(0, 80) || (status === 'offline' ? 'Offline' : status === 'idle' ? 'Idle' : 'Active');

      const now = new Date().toISOString();
      const platformUsersCol = await getPlatformUsersCol();
      await platformUsersCol.updateOne(
        { userId: req.authUser.userId },
        {
          $set: {
            lastActiveAt: now,
            activityStatus: status,
            currentActivity,
            updatedAt: now,
          },
        }
      );

      return res.json({
        ok: true,
        activityStatus: status,
        lastActiveAt: now,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/auth/logout - Mark user offline in presence state
  router.post('/logout', optionalAuth, async (req, res, next) => {
    try {
      if (req.authUser) {
        const platformUsersCol = await getPlatformUsersCol();
        await platformUsersCol.updateOne(
          { userId: req.authUser.userId },
          { $set: { activityStatus: 'offline', updatedAt: new Date().toISOString() } }
        );
      }
      return res.json({ loggedOut: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
