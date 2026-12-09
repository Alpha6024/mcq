import crypto from 'node:crypto';

const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export const ADMIN_COOKIE_NAME = 'mcq_admin_session';

/**
 * Generate daily rotating password in DD + YYYY format using Asia/Kolkata timezone.
 * Example: 09 December 2026 -> "092026".
 */
export function getDailyAdminPassword(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    year: 'numeric',
  });
  const parts = formatter.formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value || '';
  const year = parts.find((p) => p.type === 'year')?.value || '';
  return `${day}${year}`;
}

/**
 * Modular secret resolver: uses strong ADMIN_SECRET env var if configured,
 * otherwise falls back to the daily rotating password.
 */
export function getExpectedAdminSecret(date = new Date()) {
  const envSecret = (process.env.ADMIN_SECRET || '').trim();
  if (envSecret) {
    return envSecret;
  }
  return getDailyAdminPassword(date);
}

/**
 * Constant-time password comparison.
 */
export function verifyAdminPassword(candidatePassword, date = new Date()) {
  if (typeof candidatePassword !== 'string') return false;
  const candidate = candidatePassword.trim();
  const expected = getExpectedAdminSecret(date);
  if (!candidate || !expected) return false;

  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function extractTokenFromRequest(req) {
  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieHeader = String(req.headers?.cookie || '');
  if (cookieHeader) {
    const pairs = cookieHeader.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const name = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      if (name === ADMIN_COOKIE_NAME && val) {
        return decodeURIComponent(val);
      }
    }
  }

  return '';
}

export function getClientIp(req) {
  const forwarded = String(req.headers?.['x-forwarded-for'] || '');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

/**
 * In-memory login rate limiter with temporary lockout after repeated failures.
 */
export function createLoginRateLimiter({
  maxAttempts = MAX_FAILED_ATTEMPTS,
  windowMs = ATTEMPT_WINDOW_MS,
  lockoutMs = LOCKOUT_DURATION_MS,
} = {}) {
  const store = new Map();

  return {
    check(key, now = Date.now()) {
      const entry = store.get(key);
      if (!entry) return { allowed: true, remaining: maxAttempts };

      if (entry.lockedUntil && entry.lockedUntil > now) {
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
        };
      }

      if (now - entry.firstFailedAt > windowMs) {
        store.delete(key);
        return { allowed: true, remaining: maxAttempts };
      }

      return {
        allowed: true,
        remaining: Math.max(0, maxAttempts - entry.failures),
      };
    },
    recordFailure(key, now = Date.now()) {
      const entry = store.get(key);
      if (!entry || now - entry.firstFailedAt > windowMs) {
        store.set(key, { failures: 1, firstFailedAt: now, lockedUntil: 0 });
        return { locked: false, remaining: maxAttempts - 1 };
      }

      const nextFailures = entry.failures + 1;
      if (nextFailures >= maxAttempts) {
        const lockedUntil = now + lockoutMs;
        store.set(key, {
          failures: nextFailures,
          firstFailedAt: entry.firstFailedAt,
          lockedUntil,
        });
        return {
          locked: true,
          retryAfterSeconds: Math.ceil(lockoutMs / 1000),
        };
      }

      store.set(key, {
        failures: nextFailures,
        firstFailedAt: entry.firstFailedAt,
        lockedUntil: 0,
      });
      return { locked: false, remaining: maxAttempts - nextFailures };
    },
    reset(key) {
      store.delete(key);
    },
  };
}

export async function createAdminSession(sessionsCol, { ip = '', userAgent = '' } = {}) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + DEFAULT_SESSION_TTL_MS).toISOString();

  await sessionsCol.insertOne({
    tokenHash,
    createdAt,
    expiresAt,
    ip,
    userAgent: String(userAgent || '').slice(0, 200),
  });

  return { token, createdAt, expiresAt };
}

export async function verifyAdminSessionToken(sessionsCol, token) {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const session = await sessionsCol.findOne({ tokenHash });
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await sessionsCol.deleteOne({ tokenHash });
    return null;
  }

  return session;
}

export async function invalidateAdminSession(sessionsCol, token) {
  if (!token) return false;
  const tokenHash = hashSessionToken(token);
  const res = await sessionsCol.deleteOne({ tokenHash });
  return (res?.deletedCount || 0) > 0;
}

/**
 * Express middleware enforcing valid backend admin session on every protected route.
 */
export function createRequireAdminMiddleware(getSessionsCol) {
  return async function requireAdminSession(req, res, next) {
    try {
      const token = extractTokenFromRequest(req);
      if (!token) {
        return res.status(401).json({ error: 'Admin authentication required.' });
      }
      const sessionsCol = await getSessionsCol();
      const session = await verifyAdminSessionToken(sessionsCol, token);
      if (!session) {
        return res.status(401).json({ error: 'Admin session expired or invalid.' });
      }
      req.adminSession = session;
      req.adminToken = token;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export async function logAdminAction(getAuditCol, action, details = {}) {
  try {
    if (!getAuditCol) return;
    const auditCol = await getAuditCol();
    await auditCol.insertOne({
      action,
      details,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Audit logging failure should not crash primary admin response
  }
}
