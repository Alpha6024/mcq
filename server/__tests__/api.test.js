import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';
import { createLoginRateLimiter } from '../utils/adminAuth.js';

function createMockCollection(initialDocs = []) {
  const docs = initialDocs.map((d) => ({ ...d }));

  const matchFilter = (doc, filter = {}) => {
    for (const [k, v] of Object.entries(filter)) {
      if (k === '$or') {
        const anyMatch = v.some((clause) => matchFilter(doc, clause));
        if (!anyMatch) return false;
      } else if (k === '_id' && v && v.$in) {
        const strSet = new Set(v.$in.map((x) => String(x)));
        if (!strSet.has(String(doc._id))) return false;
      } else if (v && typeof v === 'object' && '$in' in v) {
        if (!v.$in.includes(doc[k])) return false;
      } else if (v instanceof RegExp) {
        if (k === 'options.text') {
          const hit = (doc.options || []).some((o) => v.test(o.text || ''));
          if (!hit) return false;
        } else if (!v.test(String(doc[k] || ''))) {
          return false;
        }
      } else if (String(doc[k]) !== String(v)) {
        return false;
      }
    }
    return true;
  };

  return {
    _docs: docs,
    async countDocuments(filter = {}) {
      return docs.filter((d) => matchFilter(d, filter)).length;
    },
    find(filter = {}) {
      let result = docs.filter((d) => matchFilter(d, filter));
      return {
        sort(spec) {
          result = [...result].sort((a, b) => {
            if (spec.createdAt === -1) {
              return new Date(b.createdAt) - new Date(a.createdAt);
            }
            return (a.questionNumber || 0) - (b.questionNumber || 0);
          });
          return this;
        },
        async toArray() {
          return result.map((d) => ({ ...d }));
        },
      };
    },
    async findOne(filter) {
      return docs.find((d) => matchFilter(d, filter)) || null;
    },
    async insertOne(doc) {
      const _id = doc._id || new ObjectId();
      docs.push({ ...doc, _id });
      return { insertedId: _id };
    },
    async insertMany(newDocs) {
      const insertedIds = {};
      newDocs.forEach((doc, idx) => {
        const _id = doc._id || new ObjectId();
        docs.push({ ...doc, _id });
        insertedIds[idx] = _id;
      });
      return { insertedCount: newDocs.length, insertedIds };
    },
    async updateOne(filter, update) {
      const target = docs.find((d) => matchFilter(d, filter));
      if (!target) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) Object.assign(target, update.$set);
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async deleteOne(filter) {
      const idx = docs.findIndex((d) => matchFilter(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      docs.splice(idx, 1);
      return { deletedCount: 1 };
    },
    async deleteMany() {
      const deletedCount = docs.length;
      docs.length = 0;
      return { deletedCount };
    },
  };
}

function requestApp(app, method, url, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.ip = '127.0.0.1';
    const normalizedHeaders = { 'content-type': 'application/json' };
    for (const [k, v] of Object.entries(headers || {})) {
      normalizedHeaders[k.toLowerCase()] = v;
    }
    req.headers = normalizedHeaders;
    req.body = body;
    if (body !== null) {
      req._body = true;
    }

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
      const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
      resolve({ status: res.statusCode, data: parsed, headers: resHeaders });
      return res;
    };
    res.end = () => resolve({ status: res.statusCode, data: {}, headers: resHeaders });

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

describe('Universal Dynamic Credits & Admin API', () => {
  let q1Id;
  let q2Id;
  let q3Id;
  let collectionsMap;
  let creditsCol;
  let historyCol;
  let sessionsCol;
  let auditCol;
  let usersCol;
  let userSessionsCol;
  let app;

  const extractUserCookie = (res) => {
    const raw = res.headers?.['set-cookie'];
    const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const found = arr.find((c) => c.startsWith('mcq_user_session='));
    return found ? found.split(';')[0] : '';
  };

  beforeEach(() => {
    q1Id = new ObjectId();
    q2Id = new ObjectId();
    q3Id = new ObjectId();

    collectionsMap = new Map();
    collectionsMap.set(
      'credit_1',
      createMockCollection([
        {
          _id: q1Id,
          collectionName: 'credit_1',
          questionNumber: 1,
          question: 'Which HTML tag creates a hyperlink?',
          codeSnippet: '<a href="https://example.com">Link</a>',
          options: [
            { key: 'A', text: '<a>' },
            { key: 'B', text: '<link>' },
          ],
          correctAnswer: 'A',
          explanation: 'Anchor tag creates links.',
          sourcePage: 1,
        },
      ])
    );
    collectionsMap.set(
      'credit_2',
      createMockCollection([
        {
          _id: q2Id,
          collectionName: 'credit_2',
          questionNumber: 1,
          question: 'Select a valid HTTP method:',
          options: [
            { key: 'A', text: 'GET' },
            { key: 'B', text: 'POST' },
            { key: 'C', text: 'FETCH' },
            { key: 'D', text: 'PUSH' },
          ],
          correctAnswer: 'A',
          acceptedAnswers: ['A', 'B'],
        },
        {
          _id: q3Id,
          collectionName: 'credit_2',
          questionNumber: 2,
          question: 'Unoptioned question example',
          options: [],
          answerText: 'Sample reference answer',
        },
      ])
    );

    creditsCol = createMockCollection([
      {
        collectionName: 'credit_1',
        displayName: 'Web Basics',
        category: 'Web',
        questionCount: 1,
        legacyCreditId: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        collectionName: 'credit_2',
        displayName: 'HTTP & APIs',
        category: 'Networking',
        questionCount: 2,
        legacyCreditId: 2,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);
    historyCol = createMockCollection([
      {
        _id: new ObjectId(),
        createdAt: '2026-12-01T08:00:00.000Z',
        mode: 'individual',
        creditId: 1,
        modeLabel: 'Credit 1',
        totalQuestions: 10,
        correctCount: 8,
        wrongCount: 2,
        unansweredCount: 0,
        marks: 8,
        maxMarks: 10,
        percentage: 80,
      },
    ]);
    sessionsCol = createMockCollection([]);
    auditCol = createMockCollection([]);
    usersCol = createMockCollection([]);
    userSessionsCol = createMockCollection([]);

    const mockDb = {
      listCollections: ({ name }) => ({
        async toArray() {
          return collectionsMap.has(name) ? [{ name }] : [];
        },
      }),
      async createCollection(name) {
        if (!collectionsMap.has(name)) {
          collectionsMap.set(name, createMockCollection([]));
        }
      },
    };

    const getCollection = async (name) => {
      if (!collectionsMap.has(name)) {
        collectionsMap.set(name, createMockCollection([]));
      }
      const col = collectionsMap.get(name);
      col.drop = async () => {
        collectionsMap.delete(name);
      };
      return col;
    };

    app = createApp({
      getDb: async () => mockDb,
      getCreditsCol: async () => creditsCol,
      getCollection,
      getHistoryCol: async () => historyCol,
      getSessionsCol: async () => sessionsCol,
      getAuditCol: async () => auditCol,
      getUsersCol: async () => usersCol,
      getUserSessionsCol: async () => userSessionsCol,
      getPlatformUsersCol: async () => createMockCollection([]),
      getAdminGrantsCol: async () => createMockCollection([]),
      getAnnouncementsCol: async () => createMockCollection([]),
      verifyAccessToken: async (tok) => {
        if (tok === 'tok-google-admin') {
          return {
            id: 'supa-default-admin',
            email: 'pranavborkar40@gmail.com',
            app_metadata: { provider: 'google' },
            user_metadata: { full_name: 'Pranav Borkar' },
          };
        }
        if (tok === 'tok-google-other') {
          return {
            id: 'supa-other',
            email: 'random@gmail.com',
            app_metadata: { provider: 'google' },
            user_metadata: { full_name: 'Random User' },
          };
        }
        return null;
      },
      rateLimiter: createLoginRateLimiter({ maxAttempts: 3 }),
      serveStatic: false,
    });
  });

  it('computes dynamic credits stats and hides answer keys on public question endpoints', async () => {
    const statsRes = await requestApp(app, 'GET', '/api/credits/stats');
    expect(statsRes.status).toBe(200);
    expect(statsRes.data.totalCredits).toBe(2);
    expect(statsRes.data.totalQuestions).toBe(3);

    const publicQuestions = await requestApp(app, 'GET', '/api/credits/credit_1/questions');
    expect(publicQuestions.status).toBe(200);
    expect(publicQuestions.data.questions[0]).not.toHaveProperty('correctAnswer');
    expect(publicQuestions.data.questions[0]).not.toHaveProperty('explanation');

    const searchRes = await requestApp(app, 'GET', '/api/questions/search?q=valid%20HTTP');
    expect(searchRes.status).toBe(200);
    expect(searchRes.data.questions).toHaveLength(1);
    expect(searchRes.data.questions[0]).not.toHaveProperty('correctAnswer');
    expect(searchRes.data.questions[0]).not.toHaveProperty('acceptedAnswers');
  });

  it('supports mixed tests on selected credits, immediate check-answer, subtest, and preserves history after credit deletion', async () => {
    const startMixed = await requestApp(app, 'POST', '/api/tests/start', {
      mode: 'mixed',
      collectionNames: ['credit_1', 'credit_2'],
    });
    expect(startMixed.status).toBe(200);
    expect(startMixed.data.questions).toHaveLength(3);

    const checkWrong = await requestApp(app, 'POST', '/api/tests/check-answer', {
      collectionName: 'credit_1',
      questionId: String(q1Id),
      selectedOption: 'B',
    });
    expect(checkWrong.status).toBe(200);
    expect(checkWrong.data.isCorrect).toBe(false);
    expect(checkWrong.data.correctAnswer).toBe('A');

    const userInit = await requestApp(app, 'POST', '/api/user/session', {
      fullName: 'Alice Student',
    });
    expect(userInit.status).toBe(201);
    const aliceCookie = extractUserCookie(userInit);
    expect(aliceCookie).toContain('mcq_user_session=');

    const submitRes = await requestApp(
      app,
      'POST',
      '/api/tests/submit',
      {
        mode: 'mixed',
        collectionNames: ['credit_1', 'credit_2'],
        items: [
          { collectionName: 'credit_1', questionId: String(q1Id) },
          { collectionName: 'credit_2', questionId: String(q2Id) },
          { collectionName: 'credit_2', questionId: String(q3Id) },
        ],
        answers: {
          [String(q1Id)]: 'B',
          [String(q2Id)]: 'B', // accepted via acceptedAnswers
        },
      },
      { cookie: aliceCookie }
    );
    expect(submitRes.status).toBe(201);
    expect(submitRes.data.evaluation.marks).toBe(1);
    expect(submitRes.data.evaluation.wrongCount).toBe(1);

    const subtestStart = await requestApp(app, 'POST', '/api/tests/start', {
      mode: 'subtest',
      items: [{ collectionName: 'credit_1', questionId: String(q1Id) }],
    });
    expect(subtestStart.status).toBe(200);
    expect(subtestStart.data.questions).toHaveLength(1);
  });

  it('authenticates default Google admin (pranavborkar40@gmail.com), enforces rate limiting, and protects all admin routes', async () => {
    // Unauthenticated admin access must fail with 401
    const unauth = await requestApp(app, 'POST', '/api/admin/credits', {
      displayName: 'Java',
      collectionName: 'java_test',
    });
    expect(unauth.status).toBe(401);

    // Unauthorized Google account triggers rate limit lockout after 3 denied attempts
    for (let i = 0; i < 3; i += 1) {
      const bad = await requestApp(app, 'POST', '/api/admin/google-login', null, {
        authorization: 'Bearer tok-google-other',
      });
      expect(bad.status).toBe(i === 2 ? 429 : 403);
    }

    const lockedOut = await requestApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-google-admin',
    });
    expect(lockedOut.status).toBe(429);
  });

  it('allows authenticated admin to create credit, import questions, delete one question, and delete a credit without harming history', async () => {
    const loginRes = await requestApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-google-admin',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.data.isDefaultAdmin).toBe(true);
    const authHeaders = { Authorization: `Bearer ${loginRes.data.token}` };

    // Create new credit
    const createRes = await requestApp(
      app,
      'POST',
      '/api/admin/credits',
      {
        displayName: 'Java Programming',
        collectionName: 'java_programming',
        category: 'Programming',
      },
      authHeaders
    );
    expect(createRes.status).toBe(201);

    // Reject disallowed fields
    const badImport = await requestApp(
      app,
      'POST',
      '/api/admin/credits/java_programming/import',
      {
        questions: [{ questionNumber: 1, question: 'Q1?', $where: '1==1' }],
      },
      authHeaders
    );
    expect(badImport.status).toBe(400);

    // Import 2 questions with identical wording but distinct questionNumbers
    const importRes = await requestApp(
      app,
      'POST',
      '/api/admin/credits/java_programming/import',
      {
        questions: [
          {
            questionNumber: 1,
            question: 'What is JVM?',
            options: [
              { key: 'A', text: 'Java Virtual Machine' },
              { key: 'B', text: 'Database' },
            ],
            correctAnswer: 'A',
          },
          {
            questionNumber: 2,
            question: 'What is JVM?',
            options: [
              { key: 'A', text: 'Runtime environment' },
              { key: 'B', text: 'Browser' },
            ],
            correctAnswer: 'A',
          },
        ],
      },
      authHeaders
    );
    expect(importRes.status).toBe(201);
    expect(importRes.data.insertedCount).toBe(2);

    // Admin fetches full questions including answer keys
    const adminQs = await requestApp(
      app,
      'GET',
      '/api/admin/credits/java_programming/questions',
      null,
      authHeaders
    );
    expect(adminQs.status).toBe(200);
    expect(adminQs.data.questions[0].correctAnswer).toBe('A');

    // Delete only questionNumber 1 (leaving questionNumber 2 with identical text intact!)
    const delOne = await requestApp(
      app,
      'DELETE',
      '/api/admin/credits/java_programming/questions/1',
      null,
      authHeaders
    );
    expect(delOne.status).toBe(200);
    expect(delOne.data.remainingCount).toBe(1);

    // Cannot delete system collections
    const delSystem = await requestApp(
      app,
      'DELETE',
      '/api/admin/credits/test_history',
      null,
      authHeaders
    );
    expect(delSystem.status).toBe(403);

    // Save a history record before deleting credit (requires test-taker session)
    const userInit = await requestApp(app, 'POST', '/api/user/session', {
      fullName: 'Tester One',
    });
    const userCookie = extractUserCookie(userInit);

    const sub = await requestApp(
      app,
      'POST',
      '/api/tests/submit',
      {
        mode: 'individual',
        collectionName: 'java_programming',
        items: [{ collectionName: 'java_programming', questionId: adminQs.data.questions[1].id }],
        answers: {},
      },
      { cookie: userCookie }
    );
    expect(sub.status).toBe(201);
    const attemptId = sub.data.attempt.id;

    // Delete credit completely
    const delCredit = await requestApp(
      app,
      'DELETE',
      '/api/admin/credits/java_programming',
      null,
      authHeaders
    );
    expect(delCredit.status).toBe(200);

    // History still works after credit deletion
    const histDetail = await requestApp(
      app,
      'GET',
      `/api/test-history/${attemptId}`,
      null,
      { cookie: userCookie }
    );
    expect(histDetail.status).toBe(200);

    // Logout invalidates session
    await requestApp(app, 'POST', '/api/admin/logout', null, authHeaders);
    const afterLogout = await requestApp(app, 'GET', '/api/admin/session', null, authHeaders);
    expect(afterLogout.status).toBe(401);
  });

  it('persists test-taker HttpOnly sessions, isolates user history, handles Switch User, and exposes filtered admin history', async () => {
    // Reject submitting without a valid user session
    const unauthSubmit = await requestApp(app, 'POST', '/api/tests/submit', {
      mode: 'individual',
      collectionName: 'credit_1',
      items: [{ collectionName: 'credit_1', questionId: String(q1Id) }],
      answers: { [String(q1Id)]: 'A' },
    });
    expect(unauthSubmit.status).toBe(401);

    // User A creates profile -> gets HttpOnly cookie
    const aliceStart = await requestApp(app, 'POST', '/api/user/session', {
      fullName: 'Alice Verma',
    });
    expect(aliceStart.status).toBe(201);
    const aliceCookie = extractUserCookie(aliceStart);
    expect(aliceStart.headers['set-cookie']).toContain('HttpOnly');

    // Verify GET /api/user/session works via cookie
    const aliceCheck = await requestApp(app, 'GET', '/api/user/session', null, {
      cookie: aliceCookie,
    });
    expect(aliceCheck.data.authenticated).toBe(true);
    expect(aliceCheck.data.user.fullName).toBe('Alice Verma');

    // Submit attempt with spoofed userId/userName in body -> backend ignores body and uses Alice's session
    const aliceSubmit = await requestApp(
      app,
      'POST',
      '/api/tests/submit',
      {
        mode: 'individual',
        collectionName: 'credit_1',
        userId: 'spoofed_user',
        userName: 'Spoofed Name',
        items: [{ collectionName: 'credit_1', questionId: String(q1Id) }],
        answers: { [String(q1Id)]: 'A' },
      },
      { cookie: aliceCookie }
    );
    expect(aliceSubmit.status).toBe(201);
    expect(aliceSubmit.data.attempt.userId).toBe(aliceCheck.data.user.userId);
    expect(aliceSubmit.data.attempt.userName).toBe('Alice Verma');

    // Alice only sees her own attempt (not the pre-seeded legacy record)
    const aliceHist = await requestApp(app, 'GET', '/api/test-history', null, {
      cookie: aliceCookie,
    });
    expect(aliceHist.data.history).toHaveLength(1);
    expect(aliceHist.data.history[0].userName).toBe('Alice Verma');

    // Switch User: logout Alice -> create Bob
    await requestApp(app, 'POST', '/api/user/logout', null, { cookie: aliceCookie });
    const aliceAfterSwitch = await requestApp(app, 'GET', '/api/user/session', null, {
      cookie: aliceCookie,
    });
    expect(aliceAfterSwitch.data.authenticated).toBe(false);

    const bobStart = await requestApp(app, 'POST', '/api/user/session', {
      fullName: 'Bob Nair',
    });
    const bobCookie = extractUserCookie(bobStart);

    // Bob cannot view Alice's history or individual attempt
    const bobHist = await requestApp(app, 'GET', '/api/test-history', null, {
      cookie: bobCookie,
    });
    expect(bobHist.data.history).toHaveLength(0);

    const bobPeekAlice = await requestApp(
      app,
      'GET',
      `/api/test-history/${aliceSubmit.data.attempt.id}`,
      null,
      { cookie: bobCookie }
    );
    expect(bobPeekAlice.status).toBe(404);

    // Admin sees ALL users (Alice + Legacy / Unknown User) and can filter by userName & credit
    const adminLogin = await requestApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-google-admin',
    });
    const adminAuth = { Authorization: `Bearer ${adminLogin.data.token}` };

    const allHist = await requestApp(app, 'GET', '/api/admin/test-history', null, adminAuth);
    expect(allHist.status).toBe(200);
    expect(allHist.data.history).toHaveLength(2);
    expect(allHist.data.history.some((h) => h.userName === 'Legacy / Unknown User')).toBe(true);
    expect(allHist.data.history.some((h) => h.userName === 'Alice Verma')).toBe(true);

    const filteredAlice = await requestApp(
      app,
      'GET',
      '/api/admin/test-history?userName=Alice',
      null,
      adminAuth
    );
    expect(filteredAlice.data.history).toHaveLength(1);
    expect(filteredAlice.data.history[0].userName).toBe('Alice Verma');
  });
});
