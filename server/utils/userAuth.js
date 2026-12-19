import crypto from 'node:crypto';

export const USER_COOKIE_NAME = 'mcq_user_session';
const USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function hashUserToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateUserToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function generateUserId() {
  if (typeof crypto.randomUUID === 'function') {
    return `usr_${crypto.randomUUID()}`;
  }
  return `usr_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

export function extractUserTokenFromRequest(req) {
  const cookieHeader = String(req.headers?.cookie || '');
  if (!cookieHeader) return '';

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (name === USER_COOKIE_NAME && val) {
      return decodeURIComponent(val);
    }
  }
  return '';
}

function isHttpsRequest(req) {
  if (req?.socket?.encrypted) return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https');
}

function appendSetCookie(res, cookieString) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieString);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieString]);
  } else {
    res.setHeader('Set-Cookie', [existing, cookieString]);
  }
}

export function setUserSessionCookie(req, res, token, expiresAt) {
  const maxAgeSec = Math.max(
    60,
    Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
  );
  const https = isHttpsRequest(req);
  const sameSite = https ? 'None; Secure' : 'Lax';
  appendSetCookie(
    res,
    `${USER_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAgeSec}`
  );
}

export function clearUserSessionCookie(req, res) {
  const https = isHttpsRequest(req);
  const sameSite = https ? 'None; Secure' : 'Lax';
  appendSetCookie(
    res,
    `${USER_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0`
  );
}

export async function createUserSession(
  userSessionsCol,
  { userId, fullName, userAgent = '' }
) {
  const token = generateUserToken();
  const tokenHash = hashUserToken(token);
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + USER_SESSION_TTL_MS).toISOString();

  await userSessionsCol.insertOne({
    tokenHash,
    userId,
    fullName,
    createdAt,
    expiresAt,
    userAgent: String(userAgent || '').slice(0, 200),
  });

  return { token, createdAt, expiresAt };
}

export async function verifyUserSessionToken(userSessionsCol, token) {
  if (!token) return null;
  const tokenHash = hashUserToken(token);
  const session = await userSessionsCol.findOne({ tokenHash });
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await userSessionsCol.deleteOne({ tokenHash });
    return null;
  }

  return session;
}

export async function invalidateUserSession(userSessionsCol, token) {
  if (!token) return false;
  const tokenHash = hashUserToken(token);
  const res = await userSessionsCol.deleteOne({ tokenHash });
  return (res?.deletedCount || 0) > 0;
}

/**
 * Resolve the authenticated test-taker from the HttpOnly cookie without trusting frontend body fields.
 */
export async function resolveAuthenticatedUser(req, getUserSessionsCol) {
  const token = extractUserTokenFromRequest(req);
  if (!token) return null;
  const userSessionsCol = await getUserSessionsCol();
  return verifyUserSessionToken(userSessionsCol, token);
}
