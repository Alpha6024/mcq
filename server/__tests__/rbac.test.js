import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';

function createMockCol(initialDocs = []) {
  const docs = initialDocs.map((d) => ({ ...d }));

  const match = (doc, filter = {}) => {
    for (const [k, v] of Object.entries(filter)) {
      if (k === '$or') {
        if (!v.some((c) => match(doc, c))) return false;
      } else if (k === '_id' && v && v.$in) {
        const set = new Set(v.$in.map(String));
        if (!set.has(String(doc._id))) return false;
      } else if (v instanceof RegExp) {
        if (!v.test(String(doc[k] || ''))) return false;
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
      let result = docs.filter((d) => match(d, filter));
      return {
        sort() {
          result = [...result].sort(
            (a, b) => (a.questionNumber || 0) - (b.questionNumber || 0)
          );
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
    async insertMany(newDocs) {
      newDocs.forEach((d) => docs.push({ ...d, _id: d._id || new ObjectId() }));
      return { insertedCount: newDocs.length };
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

describe('Phase 3 & 6: RBAC, Bank Ownership, and Public/Private Visibility', () => {
  let app;
  let collectionsMap;
  let creditsCol;
  let platformUsersCol;

  const usersByToken = {
    'tok-alice': {
      id: 'user-alice',
      email: 'alice@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'alice' },
    },
    'tok-bob': {
      id: 'user-bob',
      email: 'bob@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'bob' },
    },
    'tok-admin': {
      id: 'user-admin',
      email: 'admin@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'super_admin' },
    },
  };

  beforeEach(() => {
    collectionsMap = new Map();
    collectionsMap.set(
      'credit_1',
      createMockCol([
        {
          _id: new ObjectId(),
          collectionName: 'credit_1',
          questionNumber: 1,
          question: 'Public Legacy Q1',
          options: [
            { key: 'A', text: 'Yes' },
            { key: 'B', text: 'No' },
          ],
          correctAnswer: 'A',
        },
      ])
    );

    creditsCol = createMockCol([
      {
        bankId: 'bank-legacy-1',
        collectionName: 'credit_1',
        displayName: 'Public Legacy Bank',
        category: 'General',
        visibility: 'PUBLIC',
        ownerUserId: 'system_admin',
        ownerUsername: 'Platform Admin',
        questionCount: 1,
        legacyCreditId: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);

    platformUsersCol = createMockCol([]);

    const mockDb = {
      listCollections: ({ name }) => ({
        async toArray() {
          return collectionsMap.has(name) ? [{ name }] : [];
        },
      }),
      async createCollection(name) {
        if (!collectionsMap.has(name)) collectionsMap.set(name, createMockCol([]));
      },
    };

    const getCollection = async (name) => {
      if (!collectionsMap.has(name)) collectionsMap.set(name, createMockCol([]));
      const col = collectionsMap.get(name);
      col.drop = async () => {
        collectionsMap.delete(name);
      };
      return col;
    };

    app = createApp({
      getDb: async () => mockDb,
      getPlatformUsersCol: async () => platformUsersCol,
      getCreditsCol: async () => creditsCol,
      getCollection,
      getHistoryCol: async () => createMockCol([]),
      getSessionsCol: async () => createMockCol([]),
      getAuditCol: async () => createMockCol([]),
      getUsersCol: async () => createMockCol([]),
      getUserSessionsCol: async () => createMockCol([]),
      verifyAccessToken: async (tok) => usersByToken[tok] || null,
      getAuthPublicConfig: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'anon-key',
        bootstrapAdminEmail: 'admin@example.com',
      }),
      serveStatic: false,
    });
  });

  it('enforces owner-only edit/delete for USER and full access for ADMIN', async () => {
    // Alice creates a PRIVATE bank with 2 questions
    const createRes = await callApp(
      app,
      'POST',
      '/api/banks',
      {
        displayName: 'Java Secrets',
        category: 'Java',
        visibility: 'PRIVATE',
        questions: [
          {
            questionNumber: 1,
            question: 'What is JVM?',
            options: [
              { key: 'A', text: 'Java Virtual Machine' },
              { key: 'B', text: 'Java Visual Maker' },
            ],
            correctAnswer: 'A',
          },
          {
            questionNumber: 2,
            question: 'What is JVM?', // duplicate question wording allowed!
            options: [
              { key: 'A', text: 'Runtime environment' },
              { key: 'B', text: 'Database' },
            ],
            correctAnswer: 'A',
          },
        ],
      },
      { authorization: 'Bearer tok-alice' }
    );
    expect(createRes.status).toBe(201);
    expect(createRes.data.insertedCount).toBe(2);
    const colName = createRes.data.bank.collectionName;

    // Bob creates a bank with the EXACT same displayName -> succeeds without collection collision!
    const bobCreate = await callApp(
      app,
      'POST',
      '/api/banks',
      {
        displayName: 'Java Secrets',
        category: 'Java',
        visibility: 'PUBLIC',
        questions: [],
      },
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobCreate.status).toBe(201);
    expect(bobCreate.data.bank.collectionName).not.toBe(colName);

    // Bob CANNOT manage, edit, toggle visibility, or delete Alice's bank (403)
    const bobManage = await callApp(
      app,
      'GET',
      `/api/banks/${colName}/manage`,
      null,
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobManage.status).toBe(403);

    const bobPatch = await callApp(
      app,
      'PATCH',
      `/api/banks/${colName}`,
      { visibility: 'PUBLIC' },
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobPatch.status).toBe(403);

    const bobDelete = await callApp(
      app,
      'DELETE',
      `/api/banks/${colName}`,
      null,
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobDelete.status).toBe(403);

    // Alice CAN inspect answers & update a question in her own bank
    const aliceManage = await callApp(
      app,
      'GET',
      `/api/banks/${colName}/manage`,
      null,
      { authorization: 'Bearer tok-alice' }
    );
    expect(aliceManage.status).toBe(200);
    expect(aliceManage.data.questions[0].correctAnswer).toBe('A');

    const qId = aliceManage.data.questions[0].id;
    const aliceEditQ = await callApp(
      app,
      'PUT',
      `/api/banks/${colName}/questions/${qId}`,
      { explanation: 'JVM executes bytecode.' },
      { authorization: 'Bearer tok-alice' }
    );
    expect(aliceEditQ.status).toBe(200);
    expect(aliceEditQ.data.question.explanation).toBe('JVM executes bytecode.');

    // ADMIN CAN manage and delete Alice's bank
    const adminManage = await callApp(
      app,
      'GET',
      `/api/banks/${colName}/manage`,
      null,
      { authorization: 'Bearer tok-admin' }
    );
    expect(adminManage.status).toBe(200);

    const adminDelete = await callApp(
      app,
      'DELETE',
      `/api/banks/${colName}`,
      null,
      { authorization: 'Bearer tok-admin' }
    );
    expect(adminDelete.status).toBe(200);
  });

  it('blocks unauthorized users from listing, searching, reading, or starting tests on PRIVATE banks', async () => {
    const createRes = await callApp(
      app,
      'POST',
      '/api/banks',
      {
        displayName: 'Alice Private Notes',
        visibility: 'PRIVATE',
        questions: [
          {
            questionNumber: 1,
            question: 'Secret question alpha',
            options: [
              { key: 'A', text: 'One' },
              { key: 'B', text: 'Two' },
            ],
            correctAnswer: 'A',
          },
        ],
      },
      { authorization: 'Bearer tok-alice' }
    );
    const privateCol = createRes.data.bank.collectionName;

    // Anonymous and Bob do NOT see Alice's private bank in /api/credits or stats
    const bobList = await callApp(app, 'GET', '/api/credits', null, {
      authorization: 'Bearer tok-bob',
    });
    expect(bobList.status).toBe(200);
    expect(bobList.data.credits.some((c) => c.collectionName === privateCol)).toBe(false);

    // Alice DOES see her private bank
    const aliceList = await callApp(app, 'GET', '/api/credits', null, {
      authorization: 'Bearer tok-alice',
    });
    expect(aliceList.data.credits.some((c) => c.collectionName === privateCol)).toBe(true);

    // Bob cannot read questions, search, or start test on Alice's private bank
    const bobQuestions = await callApp(
      app,
      'GET',
      `/api/credits/${privateCol}/questions`,
      null,
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobQuestions.status).toBe(403);

    const bobSearchDirect = await callApp(
      app,
      'GET',
      `/api/questions/search?collectionName=${privateCol}&q=alpha`,
      null,
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobSearchDirect.status).toBe(403);

    const bobSearchAll = await callApp(
      app,
      'GET',
      `/api/questions/search?q=Secret`,
      null,
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobSearchAll.data.total).toBe(0);

    const bobStart = await callApp(
      app,
      'POST',
      '/api/tests/start',
      { mode: 'individual', collectionName: privateCol },
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobStart.status).toBe(403);

    // Alice toggles her bank to PUBLIC -> Bob can immediately access and start test
    const togglePublic = await callApp(
      app,
      'PATCH',
      `/api/banks/${privateCol}`,
      { visibility: 'PUBLIC' },
      { authorization: 'Bearer tok-alice' }
    );
    expect(togglePublic.status).toBe(200);

    const bobStartPublic = await callApp(
      app,
      'POST',
      '/api/tests/start',
      { mode: 'individual', collectionName: privateCol },
      { authorization: 'Bearer tok-bob' }
    );
    expect(bobStartPublic.status).toBe(200);
    expect(bobStartPublic.data.questions[0].correctAnswer).toBeUndefined();
  });
});
