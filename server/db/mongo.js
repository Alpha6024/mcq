import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { getMongoConfig } from '../config/env.js';

let client = null;
let dbInstance = null;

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
  return dbInstance;
}

export async function getQuestionsCollection() {
  const db = await connectToDatabase();
  return db.collection('questions');
}

export async function getTestHistoryCollection() {
  const db = await connectToDatabase();
  return db.collection('test_history');
}

export async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}
