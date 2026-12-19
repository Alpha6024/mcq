import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';
import { computeEffectiveActivityStatus } from '../utils/supabaseAuth.js';

function createMockCol(initialDocs = []) {
  const docs = initialDocs.map((d) => ({ ...d }));

  const match = (doc, filter = {}) => {
    for (const [k, v] of Object.entries(filter)) {
      if (String(doc[k]) !== String(v)) return false;
    }
    return true;
  };

  return {
    _docs: docs,
    async countDocuments(filter = {}) {
      return docs.filter((d) => match(d, filter)).length;
    },
    find(filter = {}) {
      const result = docs.filter((d) => match(d, filter));
      return {
        sort() {
          return this;
        },
        async toArray() {
          return result.map((d) => ({ ...d }));
        },
      };
    },
    async findOne(filter) {
      return docs.find((d) => match(d, filter)) || null;
    },
    async insertOne(doc) {
      const _id = doc._id || new ObjectId();
      docs.push({ ...doc, _id });
      return { insertedId: _id };
    },
    async updateOne(filter, update) {
      const target = docs.find((d) => match(d, filter));
      if (!target) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) Object.assign(target, update.$set);
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async deleteOne(filter) {
      const idx = docs.findIndex((d) => match(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      docs.splice(idx, 1);
      return { deletedCount: 1 };
    },
    async deleteMany(filter = {}) {
      const before = docs.length;
      for (let i = docs.length - 1; i >= 0; i -= 1) {
        if (match(docs[i], filter)) docs.splice(i, 1);
      }
      return { deletedCount: before - docs.length };
    },
  };
}

function callApp(app, method, url, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.ip = '127.0.0.1';
    req.socket = {};
    const normHeaders = { 'content-type': 'application/json' };
    for (const [k, v] of Object.entries(headers || {})) {
      normHeaders[k.toLowerCase()] = v;
    }
    req.headers = normHeaders;
    req.body = body;
    if (body !== null) req._body = true;

    const res = new EventEmitter();
    res.statusCode = 200;
    const resHeaders = {};
    res.setHeader = (k, v) => {
      resHeaders[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete resHeaders[k.toLowerCase()];
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (payload) => {
      resolve({ status: res.statusCode, data: payload, headers: resHeaders });
      return res;
    };
    res.send = (payload) => {
      resolve({ status: res.statusCode, data: payload, headers: resHeaders });
      return res;
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, data: { error: 'Not found' }, headers: resHeaders });
    });
  });
}

describe('Phase 8 & 9: Admin Platform Management & Live Active User Monitoring', () => {
  let app;
  let platformUsersCol;
  let creditsCol;
  let historyCol;
  let collectionsMap;

  const usersByToken = {
    'tok-user': {
      id: 'u-bob',
      email: 'bob@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'bob_user' },
    },
    'tok-admin': {
      id: 'u-admin',
      email: 'admin@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'admin_root' },
    },
  };

  beforeEach(() => {
    const now = Date.now();
    platformUsersCol = createMockCol([
      {
        userId: 'u-bob',
        username: 'bob_user',
        usernameLower: 'bob_user',
        email: 'bob@example.com',
        emailLower: 'bob@example.com',
        role: 'USER',
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
        lastActiveAt: new Date(now - 20_000).toISOString(), // 20s ago -> online
        activityStatus: 'online',
        currentActivity: 'Practicing MCQ test',
      },
      {
        userId: 'u-stale',
        username: 'stale_user',
        usernameLower: 'stale_user',
        email: 'stale@example.com',
        emailLower: 'stale@example.com',
        role: 'USER',
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00.000Z',
        lastActiveAt: new Date(now - 10 * 60_000).toISOString(), // 10 mins ago -> offline!
        activityStatus: 'online', // stale flag in DB must be overridden by timeout
      },
    ]);

    collectionsMap = new Map([
      ['qb_bob_private', createMockCol([{ _id: new ObjectId(), questionNumber: 1, question: 'Q1' }])],
      ['credit_1', createMockCol([{ _id: new ObjectId(), questionNumber: 1, question: 'Pub Q1' }])],
    ]);

    creditsCol = createMockCol([
      {
        collectionName: 'qb_bob_private',
        displayName: 'Bob Private Bank',
        category: 'Python',
        visibility: 'PRIVATE',
        ownerUserId: 'u-bob',
        ownerUsername: 'bob_user',
        questionCount: 1,
        createdAt: '2026-12-05T00:00:00.000Z',
      },
      {
        collectionName: 'credit_1',
        displayName: 'Core Public',
        category: 'General',
        visibility: 'PUBLIC',
        ownerUserId: 'system_admin',
        ownerUsername: 'Platform Admin',
        questionCount: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);

    historyCol = createMockCol([
      { _id: new ObjectId(), userId: 'u-bob', userName: 'bob_user', percentage: 80 },
    ]);

    const getCollection = async (name) => {
      const col = collectionsMap.get(name) || createMockCol([]);
      col.drop = async () => {
        collectionsMap.delete(name);
      };
      return col;
    };

    app = createApp({
      getPlatformUsersCol: async () => platformUsersCol,
      getCreditsCol: async () => creditsCol,
      getCollection,
      getHistoryCol: async () => historyCol,
      getSessionsCol: async () => createMockCol([]),
      getAuditCol: async () => createMockCol([]),
      getUsersCol: async () => createMockCol([]),
      getUserSessionsCol: async () => createMockCol([]),
      verifyAccessToken: async (t) => usersByToken[t] || null,
      getAuthPublicConfig: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'anon-key',
        bootstrapAdminEmail: 'admin@example.com',
      }),
      serveStatic: false,
    });
  });

  it('blocks non-admin USER accounts from admin user, bank, and presence APIs', async () => {
    const endpoints = [
      ['GET', '/api/admin/users'],
      ['GET', '/api/admin/users/u-bob'],
      ['DELETE', '/api/admin/users/u-bob'],
      ['GET', '/api/admin/banks'],
      ['GET', '/api/admin/presence'],
    ];

    for (const [method, url] of endpoints) {
      const res = await callApp(app, method, url, null, {
        authorization: 'Bearer tok-user',
      });
      expect(res.status).toBe(403);
    }
  });

  it('computes inactivity timeouts accurately and updates presence via heartbeat', async () => {
    const now = Date.now();
    expect(
      computeEffectiveActivityStatus(
        { activityStatus: 'online', lastActiveAt: new Date(now - 10_000).toISOString() },
        now
      )
    ).toBe('online');
    expect(
      computeEffectiveActivityStatus(
        { activityStatus: 'online', lastActiveAt: new Date(now - 150_000).toISOString() },
        now
      )
    ).toBe('idle');
    expect(
      computeEffectiveActivityStatus(
        { activityStatus: 'online', lastActiveAt: new Date(now - 600_000).toISOString() },
        now
      )
    ).toBe('offline');

    // Heartbeat from user updates activity status
    const hb = await callApp(
      app,
      'POST',
      '/api/auth/heartbeat',
      { status: 'online', activity: 'Creating question bank' },
      { authorization: 'Bearer tok-user' }
    );
    expect(hb.status).toBe(200);
    expect(hb.data.activityStatus).toBe('online');

    // Admin fetches live presence (syncs admin online too)
    const presence = await callApp(app, 'GET', '/api/admin/presence', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(presence.status).toBe(200);
    expect(presence.data.totalRegistered).toBe(3); // u-bob, u-stale, u-admin
    expect(presence.data.onlineCount).toBe(2); // u-bob + u-admin (u-stale is offline due to 10m timeout!)
    expect(presence.data.offlineCount).toBe(1);
    const bobOnline = presence.data.activeUsers.find((u) => u.userId === 'u-bob');
    expect(bobOnline.currentActivity).toBe('Creating question bank');
  });

  it('allows ADMIN to filter all public/private banks, inspect users, and delete a user safely without deleting test history', async () => {
    // Admin lists all banks including Bob's PRIVATE bank
    const allBanks = await callApp(app, 'GET', '/api/admin/banks?visibility=PRIVATE', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(allBanks.status).toBe(200);
    expect(allBanks.data.total).toBe(1);
    expect(allBanks.data.banks[0].ownerUsername).toBe('bob_user');

    // Admin inspects Bob's account
    const inspectBob = await callApp(app, 'GET', '/api/admin/users/u-bob', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(inspectBob.status).toBe(200);
    expect(inspectBob.data.user.bankCount).toBe(1);
    expect(inspectBob.data.user.attemptCount).toBe(1);

    // Admin cannot delete themselves
    const selfDelete = await callApp(app, 'DELETE', '/api/admin/users/u-admin', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(selfDelete.status).toBe(400);

    // Admin deletes Bob -> Bob + Bob's bank removed, test_history preserved!
    const delBob = await callApp(app, 'DELETE', '/api/admin/users/u-bob', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(delBob.status).toBe(200);
    expect(delBob.data.deleted).toBe(true);
    expect(delBob.data.deletedBanksCount).toBe(1);
    expect(collectionsMap.has('qb_bob_private')).toBe(false);
    expect(await historyCol.countDocuments({ userId: 'u-bob' })).toBe(1);
  });
});
