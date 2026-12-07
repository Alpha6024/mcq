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
