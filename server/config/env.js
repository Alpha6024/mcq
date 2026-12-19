import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, '../../atlas-credentials.env');

let envLoaded = false;

/**
 * Load Atlas credentials from atlas-credentials.env without printing secrets.
 */
export function loadAtlasEnv(envPath = process.env.ATLAS_ENV_PATH || DEFAULT_ENV_PATH) {
  if (!envLoaded) {
    dotenv.config({ path: envPath, override: false });
    envLoaded = true;
  }
}

/**
 * Build a safe MongoDB Atlas URI using MONGODB_URI, MONGODB_USERNAME, and MONGODB_PASSWORD.
 */
export function getMongoConfig() {
  loadAtlasEnv();

  const rawUri = (process.env.MONGODB_URI || '').trim();
  const username = (process.env.MONGODB_USERNAME || '').trim();
  const password = (process.env.MONGODB_PASSWORD || '').trim();

  if (!rawUri) {
    throw new Error('MONGODB_URI is not configured in atlas-credentials.env.');
  }

  let uri = rawUri;
  const encodedUser = encodeURIComponent(username);
  const encodedPass = encodeURIComponent(password);

  if (uri.includes('<username>') || uri.includes('${MONGODB_USERNAME}')) {
    uri = uri.replace(/<username>|\$\{MONGODB_USERNAME\}/g, encodedUser);
  }
  if (uri.includes('<password>') || uri.includes('${MONGODB_PASSWORD}')) {
    uri = uri.replace(/<password>|\$\{MONGODB_PASSWORD\}/g, encodedPass);
  }

  // If URI still has no user:pass@ after scheme and credentials were provided, inject them safely
  const schemeMatch = uri.match(/^(mongodb(?:\+srv)?:\/\/)(.+)$/i);
  if (schemeMatch && !schemeMatch[2].includes('@') && username && password) {
    uri = `${schemeMatch[1]}${encodedUser}:${encodedPass}@${schemeMatch[2]}`;
  }

  return {
    uri,
    dbName: 'mcq',
    port: Number(process.env.PORT) || 5000,
  };
}

/**
 * Load Supabase configuration from atlas-credentials.env or process environment.
 * Note: serviceRoleKey must NEVER be sent to frontend clients.
 */
export function getSupabaseConfig() {
  loadAtlasEnv();

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bootstrapAdminEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();

  return {
    url,
    anonKey,
    serviceRoleKey,
    bootstrapAdminEmail,
    configured: Boolean(url && (serviceRoleKey || anonKey)),
  };
}

/**
 * Load Grok API configuration (server-only).
 */
export function getGrokConfig() {
  loadAtlasEnv();

  return {
    apiKey: (process.env.GROK_API_KEY || '').trim(),
    model: (process.env.GROK_MODEL || 'grok-3-mini').trim(),
  };
}

export function getFrontendOrigin() {
  loadAtlasEnv();
  return (process.env.FRONTEND_ORIGIN || '').trim();
}
