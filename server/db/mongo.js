import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { getMongoConfig } from '../config/env.js';

let client = null;
let dbInstance = null;

export const RESERVED_COLLECTIONS = new Set([
  'credits',
  'questions',
  'questions_backup',
  'test_history',
  'admin_sessions',
  'admin_audit_logs',
  'users',
  'user_sessions',
  'platform_users',
  'admin_grants',
  'announcements',
]);

export function isValidCollectionName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!/^[a-z][a-z0-9_]{1,49}$/.test(trimmed)) return false;
  if (trimmed.startsWith('system.')) return false;
  if (RESERVED_COLLECTIONS.has(trimmed)) return false;
  return true;
}

function ensureReliableSrvDns() {
  try {
    const servers = dns.getServers();
    const onlyLoopback =
      servers.length > 0 && servers.every((s) => s === '127.0.0.1' || s === '::1');
    if (onlyLoopback) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
  } catch {
    // ignore DNS configuration errors
  }
}

/**
 * Connect (or reuse existing connection) to MongoDB Atlas database "mcq".
 */
export async function connectToDatabase() {
  if (dbInstance) {
    return dbInstance;
  }

  ensureReliableSrvDns();
  const { uri, dbName } = getMongoConfig();
  client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });

  await client.connect();
  dbInstance = client.db(dbName);
  await ensurePlatformIndexes(dbInstance);
  return dbInstance;
}

let indexesEnsured = false;

async function ensurePlatformIndexes(database) {
  if (indexesEnsured || !database) return;
  indexesEnsured = true;
  try {
    const platformUsers = database.collection('platform_users');
    await Promise.all([
      platformUsers.createIndex({ userId: 1 }, { unique: true, sparse: true }),
      platformUsers.createIndex({ emailLower: 1 }, { unique: true, sparse: true }),
      platformUsers.createIndex({ usernameLower: 1 }, { unique: true, sparse: true }),
    ]);
  } catch (err) {
    // Non-fatal if legacy test mocks or existing duplicate states prevent creation
    console.warn('Platform index check warning:', err?.message || 'Index skipped');
  }
}

export function getMongoClient() {
  return client;
}

export async function getCreditsMetaCollection() {
  const db = await connectToDatabase();
  return db.collection('credits');
}

export async function getCreditQuestionsCollection(collectionName) {
  if (!isValidCollectionName(collectionName)) {
    throw new Error(`Invalid or reserved collection name: ${collectionName}`);
  }
  const db = await connectToDatabase();
  return db.collection(collectionName);
}

export async function getTestHistoryCollection() {
  const db = await connectToDatabase();
  return db.collection('test_history');
}

export async function getAdminSessionsCollection() {
  const db = await connectToDatabase();
  return db.collection('admin_sessions');
}

export async function getAdminAuditCollection() {
  const db = await connectToDatabase();
  return db.collection('admin_audit_logs');
}

export async function getUsersCollection() {
  const db = await connectToDatabase();
  return db.collection('users');
}

export async function getUserSessionsCollection() {
  const db = await connectToDatabase();
  return db.collection('user_sessions');
}

export async function getPlatformUsersCollection() {
  const db = await connectToDatabase();
  return db.collection('platform_users');
}

export async function getAdminGrantsCollection() {
  const db = await connectToDatabase();
  return db.collection('admin_grants');
}

export async function getAnnouncementsCollection() {
  const db = await connectToDatabase();
  return db.collection('announcements');
}

export async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}
