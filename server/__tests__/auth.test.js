import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';

function createMockCol(initialDocs = []) {
  const docs = initialDocs.map((d) => ({ ...d }));

  const match = (doc, filter = {}) => {
    for (const [k, v] of Object.entries(filter)) {
      if (k === '_id' && v && v.$in) {
        const set = new Set(v.$in.map(String));
        if (!set.has(String(doc._id))) return false;
      } else if (String(doc[k]) !== String(v)) {
        return false;
      }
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

describe('Phase 2: Supabase Auth, Registration & Profile Sync', () => {
  let app;
  let platformUsersCol;
  let creditsCol;
  let historyCol;
  let qId;

  const mockTokenMap = {
    'tok-alice': {
      id: 'supa-alice-1',
      email: 'alice@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'alice_dev' },
    },
    'tok-google-1': {
      id: 'supa-google-1',
      email: 'rohan@gmail.com',
      app_metadata: { provider: 'google' },
      user_metadata: { full_name: 'Alice Dev' }, // Same base name as alice_dev to test uniqueness!
    },
    'tok-admin': {
      id: 'supa-admin-1',
      email: 'owner@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'platform_owner' },
    },
  };

  beforeEach(() => {
    qId = new ObjectId();
    platformUsersCol = createMockCol([]);
    creditsCol = createMockCol([
      {
        collectionName: 'credit_1',
        displayName: 'Core Java',
        category: 'Programming',
        questionCount: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);
    historyCol = createMockCol([]);
    const qCol = createMockCol([
      {
        _id: qId,
        collectionName: 'credit_1',
        questionNumber: 1,
        question: '2 + 2 = ?',
        options: [
          { key: 'A', text: '3' },
          { key: 'B', text: '4' },
        ],
        correctAnswer: 'B',
      },
    ]);

    app = createApp({
      getPlatformUsersCol: async () => platformUsersCol,
      getCreditsCol: async () => creditsCol,
      getCollection: async () => qCol,
      getHistoryCol: async () => historyCol,
      getSessionsCol: async () => createMockCol([]),
      getAuditCol: async () => createMockCol([]),
      getUsersCol: async () => createMockCol([]),
      getUserSessionsCol: async () => createMockCol([]),
      verifyAccessToken: async (token) => mockTokenMap[token] || null,
      getAuthPublicConfig: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'public-anon-demo-key',
        bootstrapAdminEmail: 'owner@example.com',
      }),
      serveStatic: false,
    });
  });

  it('serves only public Supabase config and never exposes service role or API secrets', async () => {
    const res = await callApp(app, 'GET', '/api/auth/config');
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      configured: true,
      supabaseUrl: 'https://demo.supabase.co',
      supabaseAnonKey: 'public-anon-demo-key',
      googleEnabled: true,
    });
    expect(JSON.stringify(res.data)).not.toContain('service');
    expect(JSON.stringify(res.data)).not.toContain('GROK');
  });

  it('enforces username/email/password validation and prevents duplicate registrations', async () => {
    const badPwd = await callApp(app, 'POST', '/api/auth/check-registration', {
      username: 'alice_dev',
      email: 'alice@example.com',
      password: 'short',
    });
    expect(badPwd.status).toBe(400);

    const okReg = await callApp(app, 'POST', '/api/auth/check-registration', {
      username: 'alice_dev',
      email: 'alice@example.com',
      password: 'Password123',
    });
    expect(okReg.status).toBe(200);
    expect(okReg.data.available).toBe(true);

    // Sync alice into MongoDB
    const syncRes = await callApp(
      app,
      'POST',
      '/api/auth/sync',
      { username: 'alice_dev', role: 'ADMIN' }, // attempt privilege escalation in body
      { authorization: 'Bearer tok-alice' }
    );
    expect(syncRes.status).toBe(200);
    expect(syncRes.data.user.role).toBe('USER'); // client role ignored!
    expect(syncRes.data.user.username).toBe('alice_dev');

    // Duplicate username (case-insensitive) rejected
    const dupUser = await callApp(app, 'POST', '/api/auth/check-registration', {
      username: 'ALICE_DEV',
      email: 'someoneelse@example.com',
      password: 'Password123',
    });
    expect(dupUser.status).toBe(409);
    expect(dupUser.data.field).toBe('username');

    // Duplicate email rejected
    const dupEmail = await callApp(app, 'POST', '/api/auth/check-registration', {
      username: 'brand_new',
      email: 'ALICE@example.com',
      password: 'Password123',
    });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.data.field).toBe('email');
  });

  it('auto-promotes bootstrap admin, rejects invalid tokens, and handles unique Google usernames', async () => {
    const unauth = await callApp(app, 'GET', '/api/auth/me');
    expect(unauth.status).toBe(401);

    const badTok = await callApp(app, 'GET', '/api/auth/me', null, {
      authorization: 'Bearer invalid-jwt',
    });
    expect(badTok.status).toBe(401);

    // Seed alice first
    await callApp(app, 'GET', '/api/auth/me', null, {
      authorization: 'Bearer tok-alice',
    });

    // Google user whose full_name collides with alice_dev gets unique handle
    const googleMe = await callApp(app, 'GET', '/api/auth/me', null, {
      authorization: 'Bearer tok-google-1',
    });
    expect(googleMe.status).toBe(200);
    expect(googleMe.data.user.username).toBe('Alice_Dev_1');
    expect(googleMe.data.user.role).toBe('USER');

    // Bootstrap admin email gets ADMIN role
    const adminMe = await callApp(app, 'GET', '/api/auth/me', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(adminMe.status).toBe(200);
    expect(adminMe.data.user.role).toBe('ADMIN');
  });

  it('associates submitted test attempts and history with the authenticated Supabase user', async () => {
    const submitRes = await callApp(
      app,
      'POST',
      '/api/tests/submit',
      {
        mode: 'individual',
        collectionName: 'credit_1',
        items: [{ collectionName: 'credit_1', questionId: String(qId) }],
        answers: { [String(qId)]: 'B' },
      },
      { authorization: 'Bearer tok-alice' }
    );
    expect(submitRes.status).toBe(201);
    expect(submitRes.data.attempt.userId).toBe('supa-alice-1');
    expect(submitRes.data.attempt.userName).toBe('alice_dev');

    const aliceHistory = await callApp(app, 'GET', '/api/test-history', null, {
      authorization: 'Bearer tok-alice',
    });
    expect(aliceHistory.status).toBe(200);
    expect(aliceHistory.data.total).toBe(1);

    const googleHistory = await callApp(app, 'GET', '/api/test-history', null, {
      authorization: 'Bearer tok-google-1',
    });
    expect(googleHistory.status).toBe(200);
    expect(googleHistory.data.total).toBe(0);
  });
});
