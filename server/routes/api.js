import express from 'express';
import { ObjectId } from 'mongodb';
import { isValidCollectionName } from '../db/mongo.js';
import {
  shuffleArray,
  mapQuestionForQuiz,
  evaluateTestSubmission,
} from '../utils/questionMapper.js';
import { resolveAuthenticatedUser } from '../utils/userAuth.js';
import { canViewBank, normalizeVisibility } from '../utils/bankAccess.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toMongoId(id) {
  const str = String(id);
  return ObjectId.isValid(str) && String(new ObjectId(str)) === str ? new ObjectId(str) : str;
}

function toMongoIds(ids) {
  return ids.map(toMongoId);
}

function mapCreditMeta(doc, liveCount = null, authUser = null, attemptCount = 0) {
  return {
    bankId: doc.bankId || `bank_${doc.collectionName}`,
    collectionName: doc.collectionName,
    displayName: doc.displayName || doc.collectionName,
    category: doc.category || 'General',
    description: doc.description || '',
    visibility: normalizeVisibility(doc.visibility),
    importMethod: doc.importMethod || 'manual',
    ownerUserId: doc.ownerUserId || 'system_admin',
    ownerUsername: doc.ownerUsername || 'Platform Admin',
    isOwner: Boolean(authUser && doc.ownerUserId === authUser.userId),
    questionCount: liveCount !== null ? liveCount : Number(doc.questionCount) || 0,
    attemptCount: Number(attemptCount) || 0,
    legacyCreditId: doc.legacyCreditId ?? null,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || doc.createdAt || null,
    lastImportedAt: doc.lastImportedAt || doc.updatedAt || doc.createdAt || null,
  };
}

function sortCredits(credits) {
  return [...credits].sort((a, b) => {
    const aLeg = a.legacyCreditId ?? Number.MAX_SAFE_INTEGER;
    const bLeg = b.legacyCreditId ?? Number.MAX_SAFE_INTEGER;
    if (aLeg !== bLeg) return aLeg - bLeg;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function mapHistorySummary(doc) {
  return {
    id: String(doc._id),
    userId: doc.userId ?? null,
    userName: doc.userName || 'Legacy / Unknown User',
    isLegacy: !doc.userId,
    createdAt: doc.createdAt,
    mode: doc.mode,
    creditId: doc.creditId ?? null,
    collectionName: doc.collectionName ?? null,
    collectionNames: Array.isArray(doc.collectionNames) ? doc.collectionNames : [],
    creditName: doc.creditName ?? null,
    modeLabel: doc.modeLabel,
    items: Array.isArray(doc.items) ? doc.items : [],
    questionIds: Array.isArray(doc.questionIds) ? doc.questionIds : [],
    totalQuestions: doc.totalQuestions,
    correctCount: doc.correctCount,
    incorrectCount: doc.incorrectCount ?? doc.wrongCount ?? 0,
    wrongCount: doc.wrongCount ?? doc.incorrectCount ?? 0,
    unansweredCount: doc.unansweredCount ?? 0,
    marks: doc.marks,
    maxMarks: doc.maxMarks,
    percentage: doc.percentage,
    userCleared: Boolean(doc.userCleared),
    hasSnapshot: Boolean(doc.resultsSnapshot),
  };
}

/**
 * Public / User API Router.
 * Never exposes correct answers through public question-fetching endpoints before submission.
 */
export function createApiRouter({
  getCreditsCol,
  getCollection,
  getHistoryCol,
  getUserSessionsCol,
  getAnnouncementsCol,
}) {
  const router = express.Router();

  async function resolveRequestUser(req) {
    if (req.authUser) {
      return {
        userId: req.authUser.userId,
        fullName: req.authUser.username || req.authUser.fullName || 'Learner',
        role: req.authUser.role || 'USER',
      };
    }
    return resolveAuthenticatedUser(req, getUserSessionsCol);
  }

  async function getAttemptCountsByCollection() {
    const counts = new Map();
    try {
      const historyCol = await getHistoryCol();
      const historyDocs = await historyCol
        .find({}, { projection: { collectionName: 1, collectionNames: 1, creditId: 1 } })
        .toArray();

      for (const h of historyDocs) {
        const cols = new Set();
        if (h.collectionName) cols.add(String(h.collectionName));
        if (Array.isArray(h.collectionNames)) {
          for (const c of h.collectionNames) {
            if (c) cols.add(String(c));
          }
        }
        if (h.creditId != null && cols.size === 0) {
          cols.add(`credit_${Number(h.creditId)}`);
        }
        for (const colName of cols) {
          counts.set(colName, (counts.get(colName) || 0) + 1);
        }
      }
    } catch {
      // ignore if history collection unavailable
    }
    return counts;
  }

  async function listSortedCreditsWithCounts(authUser = null, { includeAll = false } = {}) {
    const creditsCol = await getCreditsCol();
    const [metaDocs, attemptCounts] = await Promise.all([
      creditsCol.find({}).toArray(),
      includeAll ? Promise.resolve(new Map()) : getAttemptCountsByCollection(),
    ]);
    const visibleDocs = includeAll
      ? metaDocs
      : metaDocs.filter((meta) => canViewBank(meta, authUser));

    const enriched = await Promise.all(
      visibleDocs.map(async (meta) => {
        const attempts = attemptCounts.get(meta.collectionName) || 0;
        if (!isValidCollectionName(meta.collectionName)) {
          return mapCreditMeta(meta, 0, authUser, attempts);
        }
        const col = await getCollection(meta.collectionName);
        const count = await col.countDocuments({});
        return mapCreditMeta(meta, count, authUser, attempts);
      })
    );

    return sortCredits(enriched);
  }

  // Health check
  router.get('/health', async (_req, res, next) => {
    try {
      const credits = await listSortedCreditsWithCounts(null, { includeAll: true });
      const totalQuestions = credits.reduce((sum, c) => sum + c.questionCount, 0);
      res.json({
        ok: true,
        database: 'mcq',
        totalCredits: credits.length,
        totalQuestions,
      });
    } catch (err) {
      next(err);
    }
  });

  // Public Announcements (ImgBB cloud banner images uploaded by Admin)
  router.get('/announcements', async (_req, res, next) => {
    try {
      if (!getAnnouncementsCol) {
        return res.json({ total: 0, announcements: [] });
      }
      const announcementsCol = await getAnnouncementsCol();
      const docs = await announcementsCol.find({}).sort({ createdAt: -1, _id: -1 }).toArray();
      const announcements = docs.map((d) => ({
        id: String(d._id),
        imageUrl: d.imageUrl,
        title: d.title || '',
        linkUrl: d.linkUrl || '',
        createdAt: d.createdAt || null,
      }));
      return res.json({ total: announcements.length, announcements });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/credits
  router.get('/credits', async (req, res, next) => {
    try {
      const credits = await listSortedCreditsWithCounts(req.authUser || null);
      res.json({ total: credits.length, credits });
    } catch (err) {
      next(err);
    }
  });

  // Public Announcements (ImgBB cloud banner images uploaded by Admin)
  router.get('/announcements', async (_req, res, next) => {
    try {
      if (!getAnnouncementsCol) {
        return res.json({ total: 0, announcements: [] });
      }
      const announcementsCol = await getAnnouncementsCol();
      const docs = await announcementsCol.find({}).sort({ createdAt: -1, _id: -1 }).toArray();
      const announcements = docs.map((d) => ({
        id: String(d._id),
        imageUrl: d.imageUrl,
        title: d.title || '',
        linkUrl: d.linkUrl || '',
        createdAt: d.createdAt || null,
      }));
      return res.json({ total: announcements.length, announcements });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/credits/stats
  router.get('/credits/stats', async (req, res, next) => {
    try {
      const credits = await listSortedCreditsWithCounts(req.authUser || null);
      const totalQuestions = credits.reduce((sum, c) => sum + c.questionCount, 0);
      const creditsAvailable = credits.filter((c) => c.questionCount > 0).length;
      const totalCredits = credits.length;
      const averagePerCredit =
        totalCredits > 0 ? Math.round(totalQuestions / totalCredits) : 0;

      const latestImportAt = credits
        .map((c) => c.lastImportedAt)
        .filter(Boolean)
        .sort()
        .pop() || null;

      res.json({
        totalQuestions,
        creditsAvailable,
        totalCredits,
        averagePerCredit,
        latestImportAt,
        credits: credits.map((c) => ({
          ...c,
          count: c.questionCount,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Public Announcements (ImgBB cloud banner images uploaded by Admin)
  router.get('/announcements', async (_req, res, next) => {
    try {
      if (!getAnnouncementsCol) {
        return res.json({ total: 0, announcements: [] });
      }
      const announcementsCol = await getAnnouncementsCol();
      const docs = await announcementsCol.find({}).sort({ createdAt: -1, _id: -1 }).toArray();
      const announcements = docs.map((d) => ({
        id: String(d._id),
        imageUrl: d.imageUrl,
        title: d.title || '',
        linkUrl: d.linkUrl || '',
        createdAt: d.createdAt || null,
      }));
      return res.json({ total: announcements.length, announcements });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/credits/:collectionName/questions (Public: strips answer keys!)
  router.get('/credits/:collectionName/questions', async (req, res, next) => {
    try {
      const collectionName = String(req.params.collectionName || '').trim();
      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({ error: 'Invalid collectionName.' });
      }

      const creditsCol = await getCreditsCol();
      const creditMeta = await creditsCol.findOne({ collectionName });
      if (!creditMeta) {
        return res.status(404).json({ error: `Credit "${collectionName}" not found.` });
      }
      if (!canViewBank(creditMeta, req.authUser || null)) {
        return res.status(403).json({
          error: 'Forbidden: You do not have permission to access this private question bank.',
        });
      }

      const col = await getCollection(collectionName);
      const docs = await col.find({}).sort({ questionNumber: 1, _id: 1 }).toArray();
      const questions = docs.map((doc) => mapQuestionForQuiz(doc, creditMeta));

      return res.json({
        credit: mapCreditMeta(creditMeta, questions.length, req.authUser || null),
        total: questions.length,
        questions,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/questions/search?q=...&collectionName=... (Public: strips answer keys!)
  router.get('/questions/search', async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim();
      const targetColName = req.query.collectionName
        ? String(req.query.collectionName).trim()
        : null;

      if (targetColName && !isValidCollectionName(targetColName)) {
        return res.status(400).json({ error: 'Invalid collectionName.' });
      }

      const creditsCol = await getCreditsCol();
      const targetCreditsRaw = targetColName
        ? await creditsCol.find({ collectionName: targetColName }).toArray()
        : sortCredits(await creditsCol.find({}).toArray());

      if (targetColName && targetCreditsRaw.length === 0) {
        return res.status(404).json({ error: `Credit "${targetColName}" not found.` });
      }
      if (targetColName && !canViewBank(targetCreditsRaw[0], req.authUser || null)) {
        return res.status(403).json({
          error: 'Forbidden: You do not have permission to search this private question bank.',
        });
      }

      const targetCredits = targetCreditsRaw.filter((m) =>
        canViewBank(m, req.authUser || null)
      );

      let filter = {};
      if (q) {
        const regex = new RegExp(escapeRegex(q), 'i');
        const orClauses = [
          { question: regex },
          { codeSnippet: regex },
          { 'options.text': regex },
          { reviewNote: regex },
        ];
        if (/^\d+$/.test(q)) {
          orClauses.push({ questionNumber: Number(q) });
        }
        filter = { $or: orClauses };
      }

      const allMatches = [];
      for (const meta of targetCredits) {
        if (!isValidCollectionName(meta.collectionName)) continue;
        const col = await getCollection(meta.collectionName);
        const docs = await col.find(filter).sort({ questionNumber: 1, _id: 1 }).toArray();
        for (const doc of docs) {
          allMatches.push(mapQuestionForQuiz(doc, meta));
        }
      }

      return res.json({
        query: q,
        collectionName: targetColName,
        total: allMatches.length,
        questions: allMatches,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/tests/start
  router.post('/tests/start', async (req, res, next) => {
    try {
      const rawMode = String(req.body?.mode || '').toLowerCase();
      const isIndividual = rawMode === 'individual' || rawMode === 'credit';
      const isMixed = rawMode === 'mixed';
      const isSubtest = rawMode === 'subtest';

      if (!isIndividual && !isMixed && !isSubtest) {
        return res
          .status(400)
          .json({ error: 'Invalid test mode. Use "individual", "mixed", or "subtest".' });
      }

      const creditsCol = await getCreditsCol();
      const allCreditsRaw = sortCredits(await creditsCol.find({}).toArray());
      const creditMap = new Map(allCreditsRaw.map((c) => [c.collectionName, c]));
      const visibleCredits = allCreditsRaw.filter((c) =>
        canViewBank(c, req.authUser || null)
      );

      const collected = [];
      let collectionName = null;
      let collectionNames = [];
      let modeLabel = '';

      if (isIndividual) {
        const requestedCol = req.body?.collectionName
          ? String(req.body.collectionName).trim()
          : req.body?.creditId
            ? `credit_${Number(req.body.creditId)}`
            : '';

        if (!isValidCollectionName(requestedCol)) {
          return res.status(400).json({ error: 'Valid collectionName is required for individual mode.' });
        }

        const meta = creditMap.get(requestedCol);
        if (!meta) {
          return res.status(404).json({ error: `Credit "${requestedCol}" not found.` });
        }
        if (!canViewBank(meta, req.authUser || null)) {
          return res.status(403).json({
            error: 'Forbidden: You do not have permission to start a test on this private question bank.',
          });
        }

        collectionName = requestedCol;
        collectionNames = [requestedCol];
        modeLabel = meta.displayName || requestedCol;

        const col = await getCollection(requestedCol);
        const docs = await col.find({}).toArray();
        for (const doc of docs) {
          collected.push({ doc, meta });
        }
      } else if (isMixed) {
        const requestedList = Array.isArray(req.body?.collectionNames)
          ? req.body.collectionNames.map((n) => String(n).trim()).filter(Boolean)
          : [];

        let targetMetas = [];
        if (requestedList.length > 0) {
          for (const name of requestedList) {
            if (!isValidCollectionName(name)) {
              return res.status(400).json({ error: `Invalid collection name "${name}".` });
            }
            const meta = creditMap.get(name);
            if (!meta) {
              return res.status(404).json({ error: `Credit "${name}" not found.` });
            }
            if (!canViewBank(meta, req.authUser || null)) {
              return res.status(403).json({
                error: `Forbidden: Question bank "${meta.displayName || name}" is private.`,
              });
            }
            targetMetas.push(meta);
          }
        } else {
          targetMetas = visibleCredits;
        }

        collectionNames = targetMetas.map((m) => m.collectionName);
        modeLabel =
          requestedList.length > 0 && requestedList.length < visibleCredits.length
            ? `Mixed Test (${targetMetas.map((m) => m.displayName).join(', ')})`
            : 'All Question Banks Mixed Test';

        for (const meta of targetMetas) {
          if (!isValidCollectionName(meta.collectionName)) continue;
          const col = await getCollection(meta.collectionName);
          const docs = await col.find({}).toArray();
          for (const doc of docs) {
            collected.push({ doc, meta });
          }
        }
      } else if (isSubtest) {
        const rawItems = Array.isArray(req.body?.items) ? req.body.items : null;
        if (!rawItems || rawItems.length === 0) {
          return res
            .status(400)
            .json({ error: 'items array ({ collectionName, questionId }) is required for subtest.' });
        }

        const byCollection = new Map();
        for (const item of rawItems) {
          const colName = String(item?.collectionName || '').trim();
          const qId = String(item?.questionId || '').trim();
          if (!isValidCollectionName(colName) || !qId) continue;
          if (!byCollection.has(colName)) byCollection.set(colName, new Set());
          byCollection.get(colName).add(qId);
        }

        if (byCollection.size === 0) {
          return res.status(400).json({ error: 'No valid question references provided for subtest.' });
        }

        for (const [colName, idSet] of byCollection.entries()) {
          const meta = creditMap.get(colName) || { collectionName: colName, displayName: colName };
          if (creditMap.has(colName) && !canViewBank(meta, req.authUser || null)) {
            return res.status(403).json({
              error: `Forbidden: Question bank "${meta.displayName || colName}" is private.`,
            });
          }
          const col = await getCollection(colName);
          const docs = await col.find({ _id: { $in: toMongoIds(Array.from(idSet)) } }).toArray();
          for (const doc of docs) {
            collected.push({ doc, meta });
          }
        }

        collectionNames = Array.from(byCollection.keys());
        modeLabel = 'Wrong Questions Subtest';
      }

      if (collected.length === 0) {
        return res.status(404).json({ error: 'No questions available for the selected test configuration.' });
      }

      const shuffled = shuffleArray(collected).map(({ doc, meta }) =>
        mapQuestionForQuiz(doc, meta)
      );

      const mode = isIndividual ? 'individual' : isSubtest ? 'subtest' : 'mixed';

      return res.json({
        mode,
        collectionName,
        collectionNames,
        modeLabel,
        totalQuestions: shuffled.length,
        questions: shuffled,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/tests/check-answer
  router.post('/tests/check-answer', async (req, res, next) => {
    try {
      const collectionName = String(req.body?.collectionName || '').trim();
      const questionId = String(req.body?.questionId || '').trim();
      const selectedOptionRaw = String(req.body?.selectedOption || '').trim().toUpperCase();

      if (!isValidCollectionName(collectionName)) {
        return res.status(400).json({ error: 'Valid collectionName is required.' });
      }
      if (!questionId) {
        return res.status(400).json({ error: 'questionId is required.' });
      }
      if (!selectedOptionRaw) {
        return res.status(400).json({ error: 'selectedOption is required.' });
      }

      const creditsCol = await getCreditsCol();
      const creditMeta = await creditsCol.findOne({ collectionName });
      if (creditMeta && !canViewBank(creditMeta, req.authUser || null)) {
        return res.status(403).json({
          error: 'Forbidden: You do not have permission to access this private question bank.',
        });
      }
      const col = await getCollection(collectionName);
      const doc = await col.findOne({ _id: toMongoId(questionId) });

      if (!doc) {
        return res.status(404).json({ error: 'Question not found.' });
      }

      const evaluation = evaluateTestSubmission(
        [{ doc: { ...doc, collectionName }, creditMeta }],
        { [String(doc._id)]: selectedOptionRaw }
      );

      const item = evaluation.evaluatedItems[0];
      if (!item) {
        return res.status(404).json({ error: 'Question could not be evaluated.' });
      }

      return res.json({
        questionId: String(doc._id),
        collectionName,
        selectedOption: item.selectedOption,
        isCorrect: item.status === 'correct',
        status: item.status,
        correctAnswer: item.correctAnswer,
        acceptedAnswers: item.acceptedAnswers,
        answerText: item.answerText,
        explanation: item.question.explanation || '',
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/tests/submit
  router.post('/tests/submit', async (req, res, next) => {
    try {
      const userSession = await resolveRequestUser(req);
      if (!userSession) {
        return res.status(401).json({
          error: 'Please sign in before submitting your test.',
        });
      }

      const rawMode = String(req.body?.mode || '').toLowerCase();
      const mode =
        rawMode === 'mixed' ? 'mixed' : rawMode === 'subtest' ? 'subtest' : 'individual';
      const collectionName = req.body?.collectionName
        ? String(req.body.collectionName).trim()
        : null;
      const collectionNames = Array.isArray(req.body?.collectionNames)
        ? req.body.collectionNames.map((n) => String(n).trim()).filter(Boolean)
        : collectionName
          ? [collectionName]
          : [];

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        return res.status(400).json({ error: 'items must be a non-empty array.' });
      }

      const answers =
        req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};

      const creditsCol = await getCreditsCol();
      const allCredits = await creditsCol.find({}).toArray();
      const creditMap = new Map(allCredits.map((c) => [c.collectionName, c]));

      // Group IDs by collection to fetch efficiently while preserving exact order
      const byCol = new Map();
      const orderedCleanItems = [];
      const seenKeys = new Set();

      for (const item of rawItems) {
        const colName = String(item?.collectionName || collectionName || '').trim();
        const qId = String(item?.questionId || '').trim();
        if (!isValidCollectionName(colName) || !qId) continue;
        const compositeKey = `${colName}:${qId}`;
        if (seenKeys.has(compositeKey)) continue;
        seenKeys.add(compositeKey);
        orderedCleanItems.push({ collectionName: colName, questionId: qId });
        if (!byCol.has(colName)) byCol.set(colName, []);
        byCol.get(colName).push(qId);
      }

      if (orderedCleanItems.length === 0) {
        return res.status(400).json({ error: 'No valid question items provided.' });
      }

      const fetchedMap = new Map();
      for (const [colName, ids] of byCol.entries()) {
        const meta = creditMap.get(colName);
        if (meta && !canViewBank(meta, req.authUser || null)) {
          return res.status(403).json({
            error: `Forbidden: Question bank "${meta.displayName || colName}" is private.`,
          });
        }
        const col = await getCollection(colName);
        const docs = await col.find({ _id: { $in: toMongoIds(ids) } }).toArray();
        for (const doc of docs) {
          fetchedMap.set(`${colName}:${String(doc._id)}`, {
            doc: { ...doc, collectionName: colName },
            creditMeta: creditMap.get(colName) || { collectionName: colName, displayName: colName },
          });
        }
      }

      const orderedEntries = [];
      const validItems = [];
      for (const item of orderedCleanItems) {
        const key = `${item.collectionName}:${item.questionId}`;
        const found = fetchedMap.get(key);
        if (found) {
          orderedEntries.push(found);
          validItems.push(item);
        }
      }

      if (orderedEntries.length === 0) {
        return res.status(404).json({ error: 'No matching questions found for submission.' });
      }

      const evaluation = evaluateTestSubmission(orderedEntries, answers);

      let modeLabel = 'Practice Test';
      let creditName = null;
      if (mode === 'individual') {
        const meta = creditMap.get(collectionName);
        creditName = meta?.displayName || collectionName || 'Selected Credit';
        modeLabel = creditName;
      } else if (mode === 'subtest') {
        modeLabel = 'Wrong Questions Subtest';
      } else {
        const uniqueCols = Array.from(new Set(validItems.map((i) => i.collectionName)));
        if (uniqueCols.length < allCredits.length && uniqueCols.length > 0) {
          const names = uniqueCols.map((c) => creditMap.get(c)?.displayName || c);
          modeLabel = `Mixed Test (${names.join(', ')})`;
        } else {
          modeLabel = 'All Credits Mixed Test';
        }
      }

      const attemptDoc = {
        userId: userSession.userId,
        userName: userSession.fullName,
        createdAt: new Date().toISOString(),
        mode,
        collectionName: mode === 'individual' ? collectionName : null,
        collectionNames: collectionNames.length > 0 ? collectionNames : Array.from(byCol.keys()),
        creditName,
        modeLabel,
        items: validItems,
        questionIds: validItems.map((i) => i.questionId),
        totalQuestions: evaluation.totalQuestions,
        correctCount: evaluation.correctCount,
        incorrectCount: evaluation.incorrectCount,
        wrongCount: evaluation.wrongCount,
        unansweredCount: evaluation.unansweredCount,
        marks: evaluation.marks,
        maxMarks: evaluation.maxMarks,
        percentage: evaluation.percentage,
        resultsSnapshot: evaluation,
      };

      const historyCol = await getHistoryCol();
      const insertRes = await historyCol.insertOne(attemptDoc);

      const attempt = mapHistorySummary({
        ...attemptDoc,
        _id: insertRes.insertedId,
      });

      return res.status(201).json({
        attempt,
        evaluation,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/test-history (scoped strictly to authenticated test-taker)
  router.get('/test-history', async (req, res, next) => {
    try {
      const userSession = await resolveRequestUser(req);
      if (!userSession) {
        return res.status(401).json({ error: 'Test-taker session required.' });
      }

      const historyCol = await getHistoryCol();
      const allDocs = await historyCol
        .find({ userId: userSession.userId }, { projection: { resultsSnapshot: 0 } })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();
      const docs = allDocs.filter((d) => !d.userCleared);

      return res.json({
        total: docs.length,
        user: { userId: userSession.userId, fullName: userSession.fullName },
        history: docs.map(mapHistorySummary),
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/test-history/:id (scoped strictly to authenticated test-taker)
  router.get('/test-history/:id', async (req, res, next) => {
    try {
      const userSession = await resolveRequestUser(req);
      if (!userSession) {
        return res.status(401).json({ error: 'Test-taker session required.' });
      }

      const rawId = String(req.params.id || '');
      if (!ObjectId.isValid(rawId)) {
        return res.status(400).json({ error: 'Invalid test history ID.' });
      }

      const historyCol = await getHistoryCol();
      const doc = await historyCol.findOne({ _id: new ObjectId(rawId) });
      if (!doc || doc.userId !== userSession.userId || doc.userCleared) {
        return res.status(404).json({ error: 'Test attempt not found.' });
      }

      return res.json({
        attempt: mapHistorySummary(doc),
        evaluation: doc.resultsSnapshot || null,
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/test-history/:id (hides from user history while preserving record for admin audit)
  router.delete('/test-history/:id', async (req, res, next) => {
    try {
      const userSession = await resolveRequestUser(req);
      if (!userSession) {
        return res.status(401).json({ error: 'Test-taker session required.' });
      }

      const rawId = String(req.params.id || '');
      if (!ObjectId.isValid(rawId)) {
        return res.status(400).json({ error: 'Invalid test history ID.' });
      }

      const historyCol = await getHistoryCol();
      const doc = await historyCol.findOne({ _id: new ObjectId(rawId) });
      if (!doc || doc.userId !== userSession.userId || doc.userCleared) {
        return res.status(404).json({ error: 'Test attempt not found.' });
      }

      await historyCol.updateOne(
        { _id: new ObjectId(rawId) },
        { $set: { userCleared: true, userClearedAt: new Date().toISOString() } }
      );

      return res.json({ deleted: true, id: rawId });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/test-history (clears user's view while preserving records for Admin History)
  router.delete('/test-history', async (req, res, next) => {
    try {
      const userSession = await resolveRequestUser(req);
      if (!userSession) {
        return res.status(401).json({ error: 'Test-taker session required.' });
      }

      const historyCol = await getHistoryCol();
      const now = new Date().toISOString();
      const userDocs = await historyCol.find({ userId: userSession.userId }).toArray();
      const activeDocs = userDocs.filter((d) => !d.userCleared);

      if (typeof historyCol.updateMany === 'function') {
        await historyCol.updateMany(
          { userId: userSession.userId },
          { $set: { userCleared: true, userClearedAt: now } }
        );
      } else {
        for (const d of activeDocs) {
          await historyCol.updateOne(
            { _id: d._id },
            { $set: { userCleared: true, userClearedAt: now } }
          );
        }
      }

      return res.json({ deletedCount: activeDocs.length });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
