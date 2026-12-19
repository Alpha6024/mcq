import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';
import { computeEffectiveActivityStatus } from '../utils/supabaseAuth.js';
import { uploadImageToImgbb } from '../utils/imgbbClient.js';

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
  let adminGrantsCol;
  let announcementsCol;
  let sessionsCol;
  let collectionsMap;

  const usersByToken = {
    'tok-user': {
      id: 'u-bob',
      email: 'bob@example.com',
      app_metadata: { provider: 'google' },
      user_metadata: { username: 'bob_user' },
    },
    'tok-non-google-admin': {
      id: 'u-email-admin',
      email: 'pranavborkar40@gmail.com',
      app_metadata: { provider: 'email' }, // non-Google login must be rejected on Google admin login!
      user_metadata: { username: 'pranav_email' },
    },
    'tok-admin': {
      id: 'u-admin',
      email: 'pranavborkar40@gmail.com',
      app_metadata: { provider: 'google' },
      user_metadata: { username: 'pranavborkar40' },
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
      {
        _id: new ObjectId(),
        userId: 'u-bob',
        userName: 'bob_user',
        collectionName: 'credit_1',
        modeLabel: 'Core Public',
        percentage: 80,
      },
    ]);
    adminGrantsCol = createMockCol([]);
    announcementsCol = createMockCol([
      {
        _id: new ObjectId(),
        imageUrl: 'https://i.ibb.co/demo/banner1.png',
        title: 'Exam Prep Launch',
        linkUrl: 'https://example.com',
        deleteUrl: 'https://ibb.co/secret-delete-token',
        uploadedBy: 'pranavborkar40@gmail.com',
        createdAt: '2026-12-10T00:00:00.000Z',
      },
    ]);
    sessionsCol = createMockCol([]);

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
      getSessionsCol: async () => sessionsCol,
      getAdminGrantsCol: async () => adminGrantsCol,
      getAnnouncementsCol: async () => announcementsCol,
      getAuditCol: async () => createMockCol([]),
      getUsersCol: async () => createMockCol([]),
      getUserSessionsCol: async () => createMockCol([]),
      verifyAccessToken: async (t) => usersByToken[t] || null,
      getAuthPublicConfig: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'anon-key',
        bootstrapAdminEmail: 'pranavborkar40@gmail.com',
      }),
      serveStatic: false,
    });
  });

  async function loginAdminViaGoogle() {
    const res = await callApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-admin',
    });
    expect(res.status).toBe(200);
    return res.data.token;
  }

  it('strictly requires Google authentication as default admin (pranavborkar40@gmail.com) or granted email', async () => {
    const endpoints = [
      ['GET', '/api/admin/users'],
      ['GET', '/api/admin/users/u-bob'],
      ['DELETE', '/api/admin/users/u-bob'],
      ['GET', '/api/admin/banks'],
      ['GET', '/api/admin/presence'],
      ['GET', '/api/admin/grants'],
      ['GET', '/api/admin/announcements'],
    ];

    for (const [method, url] of endpoints) {
      const resUser = await callApp(app, method, url, null, {
        authorization: 'Bearer tok-user',
      });
      expect(resUser.status).toBe(401);

      const resAdminJwtOnly = await callApp(app, method, url, null, {
        authorization: 'Bearer tok-admin',
      });
      expect(resAdminJwtOnly.status).toBe(401);
    }

    // Non-Google login (even with default admin email) is rejected (403)
    const nonGoogleAttempt = await callApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-non-google-admin',
    });
    expect(nonGoogleAttempt.status).toBe(403);

    // Unauthorized Google account is rejected (403)
    const ungrantedGoogle = await callApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-user',
    });
    expect(ungrantedGoogle.status).toBe(403);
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

    const adminTok = await loginAdminViaGoogle();
    const presence = await callApp(app, 'GET', '/api/admin/presence', null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(presence.status).toBe(200);
    expect(presence.data.totalRegistered).toBe(3); // u-bob, u-stale, u-admin
    expect(presence.data.onlineCount).toBe(2); // u-bob + u-admin (u-stale is offline due to 10m timeout!)
    expect(presence.data.offlineCount).toBe(1);
    const bobOnline = presence.data.activeUsers.find((u) => u.userId === 'u-bob');
    expect(bobOnline.currentActivity).toBe('Creating question bank');
  });

  it('allows Google ADMIN to filter all public/private banks, inspect users, grant/revoke temporary admin access, and delete users', async () => {
    const adminTok = await loginAdminViaGoogle();

    // Admin lists all banks including Bob's PRIVATE bank
    const allBanks = await callApp(app, 'GET', '/api/admin/banks?visibility=PRIVATE', null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(allBanks.status).toBe(200);
    expect(allBanks.data.total).toBe(1);
    expect(allBanks.data.banks[0].ownerUsername).toBe('bob_user');

    // Admin grants Bob temporary 5-hour admin access by email
    const addGrant = await callApp(
      app,
      'POST',
      '/api/admin/grants',
      { email: 'bob@example.com', validityType: '5h' },
      { authorization: `Bearer ${adminTok}` }
    );
    expect(addGrant.status).toBe(201);
    const grantId = addGrant.data.grant.id;

    // Bob logs into admin via Google OAuth using his granted email
    const claimRes = await callApp(app, 'POST', '/api/admin/google-login', null, {
      authorization: 'Bearer tok-user',
    });
    expect(claimRes.status).toBe(200);
    const bobAdminTok = claimRes.data.token;

    const bobAdminCheck = await callApp(app, 'GET', '/api/admin/session', null, {
      authorization: `Bearer ${bobAdminTok}`,
    });
    expect(bobAdminCheck.status).toBe(200);

    // Admin revokes Bob's grant -> Bob's admin session stops working immediately
    const revokeRes = await callApp(app, 'DELETE', `/api/admin/grants/${grantId}`, null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(revokeRes.status).toBe(200);

    const bobAfterRevoke = await callApp(app, 'GET', '/api/admin/session', null, {
      authorization: `Bearer ${bobAdminTok}`,
    });
    expect(bobAfterRevoke.status).toBe(401);

    // Admin inspects Bob's account
    const inspectBob = await callApp(app, 'GET', '/api/admin/users/u-bob', null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(inspectBob.status).toBe(200);
    expect(inspectBob.data.user.bankCount).toBe(1);
    expect(inspectBob.data.user.attemptCount).toBe(1);

    // Admin deletes Bob -> Bob + Bob's bank removed, test_history preserved!
    const delBob = await callApp(app, 'DELETE', '/api/admin/users/u-bob', null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(delBob.status).toBe(200);
    expect(delBob.data.deleted).toBe(true);
    expect(delBob.data.deletedBanksCount).toBe(1);
    expect(collectionsMap.has('qb_bob_private')).toBe(false);
    expect(await historyCol.countDocuments({ userId: 'u-bob' })).toBe(1);
  });

  it('preserves user-cleared history for admins, adds trending attemptCount, and lets admin permanently delete history', async () => {
    // Public credits include trending attemptCount from test_history
    const creditsRes = await callApp(app, 'GET', '/api/credits');
    expect(creditsRes.status).toBe(200);
    const coreCredit = creditsRes.data.credits.find((c) => c.collectionName === 'credit_1');
    expect(coreCredit.attemptCount).toBe(1);

    // Bob sees 1 history item, then clicks Clear History
    const beforeClear = await callApp(app, 'GET', '/api/test-history', null, {
      authorization: 'Bearer tok-user',
    });
    expect(beforeClear.data.total).toBe(1);

    const clearRes = await callApp(app, 'DELETE', '/api/test-history', null, {
      authorization: 'Bearer tok-user',
    });
    expect(clearRes.status).toBe(200);

    // Bob sees 0 items now
    const afterClear = await callApp(app, 'GET', '/api/test-history', null, {
      authorization: 'Bearer tok-user',
    });
    expect(afterClear.data.total).toBe(0);

    // Admin STILL sees the cleared record with userCleared: true, and can permanently delete it
    const adminTok = await loginAdminViaGoogle();
    const adminHist = await callApp(app, 'GET', '/api/admin/test-history', null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(adminHist.status).toBe(200);
    expect(adminHist.data.total).toBe(1);
    expect(adminHist.data.history[0].userCleared).toBe(true);

    const delAdminHist = await callApp(
      app,
      'DELETE',
      `/api/admin/test-history/${adminHist.data.history[0].id}`,
      null,
      { authorization: `Bearer ${adminTok}` }
    );
    expect(delAdminHist.status).toBe(200);
    expect(await historyCol.countDocuments({})).toBe(0);
  });

  it('serves ImgBB announcement banners publicly without deleteUrl/secrets and restricts delete to admin', async () => {
    // Unit test uploadImageToImgbb POST FormData payload
    let sentKey = '';
    const uploadRes = await uploadImageToImgbb(
      Buffer.from('fake-png-bytes'),
      { name: 'Test Banner' },
      {
        imgbbConfig: { apiKey: 'imgbb-secret-key' },
        fetchImpl: async (url, opts) => {
          expect(url).toBe('https://api.imgbb.com/1/upload');
          expect(opts.method).toBe('POST');
          sentKey = opts.body.get('key');
          return {
            ok: true,
            status: 200,
            async json() {
              return {
                success: true,
                status: 200,
                data: {
                  id: 'abc123',
                  title: 'Test_Banner',
                  url: 'https://i.ibb.co/demo/test.png',
                  display_url: 'https://i.ibb.co/demo/test.png',
                  delete_url: 'https://ibb.co/delete/abc',
                },
              };
            },
          };
        },
      }
    );
    expect(sentKey).toBe('imgbb-secret-key');
    expect(uploadRes.imageUrl).toBe('https://i.ibb.co/demo/test.png');

    // Public GET /api/announcements exposes imageUrl but hides deleteUrl
    const pubAnn = await callApp(app, 'GET', '/api/announcements');
    expect(pubAnn.status).toBe(200);
    expect(pubAnn.data.announcements).toHaveLength(1);
    expect(pubAnn.data.announcements[0]).not.toHaveProperty('deleteUrl');

    // Normal user cannot delete announcements
    const annId = pubAnn.data.announcements[0].id;
    const userDel = await callApp(app, 'DELETE', `/api/admin/announcements/${annId}`, null, {
      authorization: 'Bearer tok-user',
    });
    expect(userDel.status).toBe(401);

    // Admin can delete announcement
    const adminTok = await loginAdminViaGoogle();
    const adminDel = await callApp(app, 'DELETE', `/api/admin/announcements/${annId}`, null, {
      authorization: `Bearer ${adminTok}`,
    });
    expect(adminDel.status).toBe(200);

    const afterDel = await callApp(app, 'GET', '/api/announcements');
    expect(afterDel.data.announcements).toHaveLength(0);
  });
});
