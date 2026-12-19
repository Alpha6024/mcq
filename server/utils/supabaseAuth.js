import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from '../config/env.js';

let cachedAdminClient = null;
let cachedKeySignature = '';

/**
 * Return a backend Supabase client using service role key (or anon key fallback for token check).
 * Never expose this client or its service key to frontend bundles.
 */
export function getSupabaseAdminClient() {
  const cfg = getSupabaseConfig();
  if (!cfg.url) return null;
  const key = cfg.serviceRoleKey || cfg.anonKey;
  if (!key) return null;

  const sig = `${cfg.url}|${key.slice(0, 12)}`;
  if (!cachedAdminClient || cachedKeySignature !== sig) {
    cachedAdminClient = createClient(cfg.url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedKeySignature = sig;
  }
  return cachedAdminClient;
}

export function validateUsername(username) {
  const cleaned = String(username || '').trim();
  if (!cleaned) return 'Username is required.';
  if (cleaned.length < 3 || cleaned.length > 30) {
    return 'Username must be between 3 and 30 characters.';
  }
  if (!/^[a-zA-Z0-9_]+$/.test(cleaned)) {
    return 'Username can only contain letters, numbers, and underscores.';
  }
  if (/^(admin|administrator|system|root|support)$/i.test(cleaned)) {
    return 'This username is reserved.';
  }
  return '';
}

export function validateEmail(email) {
  const cleaned = String(email || '').trim().toLowerCase();
  if (!cleaned) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
    return 'Please enter a valid email address.';
  }
  return '';
}

export function validatePassword(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return 'Password must include at least one letter and one number.';
  }
  return '';
}

export function extractBearerToken(req) {
  const authHeader = String(req?.headers?.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export const PRESENCE_ONLINE_WINDOW_MS = 90 * 1000; // 90 seconds active
export const PRESENCE_IDLE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes idle

/**
 * Derive authoritative online/idle/offline presence from lastActiveAt timestamp
 * so closed tabs or disconnected clients automatically become offline.
 */
export function computeEffectiveActivityStatus(doc, nowMs = Date.now()) {
  if (!doc || doc.activityStatus === 'offline') return 'offline';
  const ts = doc.lastActiveAt ? new Date(doc.lastActiveAt).getTime() : 0;
  if (!ts || Number.isNaN(ts)) return 'offline';
  const elapsed = nowMs - ts;
  if (elapsed <= PRESENCE_ONLINE_WINDOW_MS) {
    return doc.activityStatus === 'idle' ? 'idle' : 'online';
  }
  if (elapsed <= PRESENCE_IDLE_WINDOW_MS) {
    return 'idle';
  }
  return 'offline';
}

export async function deleteSupabaseAuthUser(userId) {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.serviceRoleKey || !userId) {
    return { deletedInSupabase: false };
  }
  const client = getSupabaseAdminClient();
  if (!client?.auth?.admin?.deleteUser) {
    return { deletedInSupabase: false };
  }
  const { error } = await client.auth.admin.deleteUser(userId);
  if (error) {
    throw new Error(`Supabase user removal failed: ${error.message}`);
  }
  return { deletedInSupabase: true };
}

export function toPublicPlatformUser(doc, nowMs = Date.now()) {
  if (!doc) return null;
  const effectiveStatus = computeEffectiveActivityStatus(doc, nowMs);
  return {
    userId: doc.userId,
    username: doc.username,
    email: doc.email,
    fullName: doc.fullName || doc.username,
    authProvider: doc.authProvider || 'email',
    role: doc.role === 'ADMIN' ? 'ADMIN' : 'USER',
    status: doc.status || 'ACTIVE',
    createdAt: doc.createdAt || null,
    lastActiveAt: doc.lastActiveAt || null,
    activityStatus: effectiveStatus,
    currentActivity: effectiveStatus === 'offline' ? 'Offline' : doc.currentActivity || 'Active',
  };
}

export async function deriveUniqueUsername({
  baseName = '',
  email = '',
  platformUsersCol,
  excludeUserId = '',
}) {
  const seedRaw =
    String(baseName || '').trim() || String(email || '').split('@')[0] || 'learner';
  let seed = seedRaw
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 22);
  if (seed.length < 3) {
    seed = `user_${seed || 'mcq'}`;
  }
  if (/^(admin|administrator|system|root|support)$/i.test(seed)) {
    seed = `member_${seed}`.slice(0, 22);
  }

  let candidate = seed;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const existing = await platformUsersCol.findOne({
      usernameLower: candidate.toLowerCase(),
    });
    if (!existing || existing.userId === excludeUserId) {
      return candidate;
    }
    const suffix =
      attempt < 10 ? `_${attempt + 1}` : `_${crypto.randomBytes(2).toString('hex')}`;
    candidate = `${seed.slice(0, 24)}${suffix}`;
  }

  return `user_${crypto.randomBytes(4).toString('hex')}`;
}

export async function syncPlatformUser({
  supabaseUser,
  platformUsersCol,
  requestedUsername = '',
  bootstrapAdminEmail = '',
}) {
  if (!supabaseUser?.id) {
    const err = new Error('Invalid authenticated user payload.');
    err.statusCode = 401;
    throw err;
  }

  const userId = String(supabaseUser.id);
  const email = String(supabaseUser.email || '').trim();
  const emailLower = email.toLowerCase();
  const authProvider = String(
    supabaseUser.app_metadata?.provider || 'email'
  ).toLowerCase();
  const fullNameFromMeta = String(
    supabaseUser.user_metadata?.full_name ||
      supabaseUser.user_metadata?.name ||
      ''
  ).trim();
  const metaUsername = String(supabaseUser.user_metadata?.username || '').trim();
  const candidateRequestedUsername = String(requestedUsername || metaUsername || '').trim();

  let existing = await platformUsersCol.findOne({ userId });
  if (!existing && emailLower) {
    existing = await platformUsersCol.findOne({ emailLower });
  }

  if (existing && existing.status === 'DISABLED') {
    const err = new Error('Your account has been disabled by an administrator.');
    err.statusCode = 403;
    throw err;
  }

  const bootstrapEmail = String(bootstrapAdminEmail || '').trim().toLowerCase();
  const resolvedRole =
    existing?.role === 'ADMIN' || (bootstrapEmail && emailLower === bootstrapEmail)
      ? 'ADMIN'
      : existing?.role || 'USER';

  const now = new Date().toISOString();

  if (existing) {
    const updates = {
      userId,
      email: email || existing.email,
      emailLower: emailLower || existing.emailLower,
      fullName: fullNameFromMeta || existing.fullName || existing.username,
      role: resolvedRole,
      updatedAt: now,
      lastActiveAt: now,
      activityStatus: 'online',
    };

    await platformUsersCol.updateOne({ _id: existing._id }, { $set: updates });
    return toPublicPlatformUser({ ...existing, ...updates });
  }

  // New user registration/first-login sync
  let username = '';
  if (candidateRequestedUsername) {
    const usernameError = validateUsername(candidateRequestedUsername);
    if (usernameError) {
      const err = new Error(usernameError);
      err.statusCode = 400;
      throw err;
    }

    const conflict = await platformUsersCol.findOne({
      usernameLower: candidateRequestedUsername.toLowerCase(),
    });
    if (conflict) {
      const err = new Error('This username is already taken.');
      err.statusCode = 409;
      throw err;
    }
    username = candidateRequestedUsername;
  } else {
    username = await deriveUniqueUsername({
      baseName: fullNameFromMeta,
      email,
      platformUsersCol,
      excludeUserId: userId,
    });
  }

  const doc = {
    userId,
    username,
    usernameLower: username.toLowerCase(),
    email,
    emailLower,
    fullName: fullNameFromMeta || username,
    authProvider,
    role: resolvedRole,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    lastActiveAt: now,
    activityStatus: 'online',
  };

  await platformUsersCol.insertOne(doc);
  return toPublicPlatformUser(doc);
}

/**
 * Default JWT verifier calling Supabase Auth API server-side.
 */
export async function defaultVerifySupabaseToken(token) {
  if (!token) return null;
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    const err = new Error('Supabase Auth is not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return null;
  }
  return data.user;
}

/**
 * Strict middleware: requires valid Supabase JWT and resolves authoritative MongoDB role.
 */
export function createRequireSupabaseAuth({
  getPlatformUsersCol,
  verifyAccessToken = defaultVerifySupabaseToken,
  getBootstrapAdminEmail = () => getSupabaseConfig().bootstrapAdminEmail,
}) {
  return async function requireSupabaseAuth(req, res, next) {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please sign in.' });
      }

      const supabaseUser = await verifyAccessToken(token);
      if (!supabaseUser) {
        return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      }

      const platformUsersCol = await getPlatformUsersCol();
      const user = await syncPlatformUser({
        supabaseUser,
        platformUsersCol,
        bootstrapAdminEmail: getBootstrapAdminEmail(),
      });

      req.authUser = user;
      req.supabaseUser = supabaseUser;
      return next();
    } catch (err) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return next(err);
    }
  };
}

/**
 * Optional auth middleware: attaches req.authUser when a valid Bearer token is present, otherwise null.
 */
export function createOptionalSupabaseAuth({
  getPlatformUsersCol,
  verifyAccessToken = defaultVerifySupabaseToken,
  getBootstrapAdminEmail = () => getSupabaseConfig().bootstrapAdminEmail,
}) {
  return async function optionalSupabaseAuth(req, _res, next) {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        req.authUser = null;
        return next();
      }

      const supabaseUser = await verifyAccessToken(token);
      if (!supabaseUser) {
        req.authUser = null;
        return next();
      }

      const platformUsersCol = await getPlatformUsersCol();
      req.authUser = await syncPlatformUser({
        supabaseUser,
        platformUsersCol,
        bootstrapAdminEmail: getBootstrapAdminEmail(),
      });
      return next();
    } catch {
      req.authUser = null;
      return next();
    }
  };
}

/**
 * Role-based access control middleware (must run after requireSupabaseAuth).
 */
export function requireRole(expectedRole) {
  return function roleGuard(req, res, next) {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.authUser.role !== expectedRole) {
      return res.status(403).json({ error: 'Insufficient permissions for this action.' });
    }
    return next();
  };
}
