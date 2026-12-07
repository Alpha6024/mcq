import express from 'express';
import { ObjectId } from 'mongodb';
import {
  shuffleArray,
  mapQuestionForQuiz,
  mapQuestionForManagement,
  evaluateTestSubmission,
} from '../utils/questionMapper.js';

const VALID_CREDIT_IDS = [1, 2, 3, 4];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseCreditId(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || !VALID_CREDIT_IDS.includes(num)) {
    return NaN;
  }
  return num;
}

function toMongoIds(ids) {
  return ids.map((id) => {
    const str = String(id);
    return ObjectId.isValid(str) && String(new ObjectId(str)) === str ? new ObjectId(str) : str;
  });
}

function mapHistorySummary(doc) {
  return {
    id: String(doc._id),
    createdAt: doc.createdAt,
    mode: doc.mode,
    creditId: doc.creditId ?? null,
    modeLabel: doc.modeLabel,
    questionIds: Array.isArray(doc.questionIds) ? doc.questionIds : [],
    totalQuestions: doc.totalQuestions,
    correctCount: doc.correctCount,
    incorrectCount: doc.incorrectCount ?? doc.wrongCount ?? 0,
    wrongCount: doc.wrongCount ?? doc.incorrectCount ?? 0,
    unansweredCount: doc.unansweredCount ?? 0,
    marks: doc.marks,
    maxMarks: doc.maxMarks,
    percentage: doc.percentage,
    hasSnapshot: Boolean(doc.resultsSnapshot),
  };
}

/**
 * Create API router with injected collection resolvers (supports live MongoDB or test mocks).
 */
export function createApiRouter({ getQuestionsCol, getHistoryCol }) {
  const router = express.Router();

  // Health check
  router.get('/health', async (_req, res, next) => {
    try {
      const col = await getQuestionsCol();
      const total = await col.countDocuments({ creditId: { $in: VALID_CREDIT_IDS } });
      res.json({ ok: true, database: 'mcq', totalQuestions: total });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/credits/stats
  router.get('/credits/stats', async (_req, res, next) => {
    try {
      const questionsCol = await getQuestionsCol();
      const aggregated = await questionsCol
        .aggregate([
          { $match: { creditId: { $in: VALID_CREDIT_IDS } } },
          { $group: { _id: '$creditId', count: { $sum: 1 } } },
        ])
        .toArray();

      const countMap = new Map(aggregated.map((row) => [Number(row._id), Number(row.count)]));
      const credits = VALID_CREDIT_IDS.map((creditId) => ({
        creditId,
        label: `Credit ${creditId}`,
        count: countMap.get(creditId) || 0,
      }));

      const totalQuestions = credits.reduce((sum, c) => sum + c.count, 0);
      const creditsAvailable = credits.filter((c) => c.count > 0).length;
      const averagePerCredit =
        totalQuestions > 0 ? Math.round(totalQuestions / VALID_CREDIT_IDS.length) : 0;

      res.json({
        totalQuestions,
        creditsAvailable,
        totalCredits: VALID_CREDIT_IDS.length,
        averagePerCredit,
        credits,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/questions?creditId=1
  router.get('/questions', async (req, res, next) => {
    try {
      const creditId = parseCreditId(req.query.creditId);
      if (Number.isNaN(creditId)) {
        return res.status(400).json({ error: 'Invalid creditId. Must be 1, 2, 3, or 4.' });
      }

      const questionsCol = await getQuestionsCol();
      const filter = creditId ? { creditId } : { creditId: { $in: VALID_CREDIT_IDS } };
      const docs = await questionsCol
        .find(filter)
        .sort({ creditId: 1, questionNumber: 1, _id: 1 })
        .toArray();

      const questions = docs.map(mapQuestionForManagement);
      return res.json({
        creditId: creditId || null,
        total: questions.length,
        questions,
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/questions/search?q=...&creditId=...
  router.get('/questions/search', async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim();
      const creditId = parseCreditId(req.query.creditId);
      if (Number.isNaN(creditId)) {
        return res.status(400).json({ error: 'Invalid creditId. Must be 1, 2, 3, or 4.' });
      }

      const questionsCol = await getQuestionsCol();
      const baseFilter = creditId ? { creditId } : { creditId: { $in: VALID_CREDIT_IDS } };

      let filter = baseFilter;
      if (q) {
        const regex = new RegExp(escapeRegex(q), 'i');
        const orClauses = [
          { question: regex },
          { codeSnippet: regex },
          { 'options.text': regex },
          { answerText: regex },
          { reviewNote: regex },
        ];
        if (/^\d+$/.test(q)) {
          orClauses.push({ questionNumber: Number(q) });
        }
        filter = { ...baseFilter, $or: orClauses };
      }

      const docs = await questionsCol
        .find(filter)
        .sort({ creditId: 1, questionNumber: 1, _id: 1 })
        .toArray();

      const questions = docs.map(mapQuestionForManagement);
      return res.json({
        query: q,
        creditId: creditId || null,
        total: questions.length,
        questions,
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

      let creditId = null;
      let filter = { creditId: { $in: VALID_CREDIT_IDS } };

      if (isIndividual) {
        creditId = parseCreditId(req.body?.creditId);
        if (!creditId || Number.isNaN(creditId)) {
          return res
            .status(400)
            .json({ error: 'Valid creditId (1, 2, 3, or 4) is required for individual mode.' });
        }
        filter = { creditId };
      } else if (isSubtest) {
        const rawIds = req.body?.questionIds;
        if (!Array.isArray(rawIds) || rawIds.length === 0) {
          return res
            .status(400)
            .json({ error: 'questionIds array is required for wrong-questions subtest.' });
        }
        const uniqueIds = Array.from(new Set(rawIds.map((id) => String(id))));
        filter = { _id: { $in: toMongoIds(uniqueIds) } };
      }

      const questionsCol = await getQuestionsCol();
      const docs = await questionsCol.find(filter).toArray();

      if (docs.length === 0) {
        return res.status(404).json({
          error: isIndividual
            ? `No questions available for Credit ${creditId}.`
            : isSubtest
              ? 'No matching questions found for subtest.'
              : 'No questions available across credits.',
        });
      }

      // Shuffle questions before starting and strip ALL answer keys!
      const shuffled = shuffleArray(docs).map(mapQuestionForQuiz);

      const mode = isIndividual ? 'individual' : isSubtest ? 'subtest' : 'mixed';
      const modeLabel = isIndividual
        ? `Individual Credit Test (Credit ${creditId})`
        : isSubtest
          ? 'Wrong Questions Subtest'
          : 'All Credits Mixed Test';

      return res.json({
        mode,
        creditId,
        modeLabel,
        totalQuestions: shuffled.length,
        questions: shuffled,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/tests/check-answer (immediate evaluation per question without exposing full bank keys)
  router.post('/tests/check-answer', async (req, res, next) => {
    try {
      const questionId = String(req.body?.questionId || '').trim();
      const selectedOptionRaw = String(req.body?.selectedOption || '').trim().toUpperCase();

      if (!questionId) {
        return res.status(400).json({ error: 'questionId is required.' });
      }
      if (!selectedOptionRaw) {
        return res.status(400).json({ error: 'selectedOption is required.' });
      }

      const questionsCol = await getQuestionsCol();
      const [mongoId] = toMongoIds([questionId]);
      const doc = await questionsCol.findOne({ _id: mongoId });

      if (!doc) {
        return res.status(404).json({ error: 'Question not found.' });
      }

      const docsById = new Map([[String(doc._id), doc]]);
      const evaluation = evaluateTestSubmission(docsById, [String(doc._id)], {
        [String(doc._id)]: selectedOptionRaw,
      });

      const item = evaluation.evaluatedItems[0];
      if (!item) {
        return res.status(404).json({ error: 'Question could not be evaluated.' });
      }

      return res.json({
        questionId: String(doc._id),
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
      const rawMode = String(req.body?.mode || '').toLowerCase();
      const mode =
        rawMode === 'mixed' ? 'mixed' : rawMode === 'subtest' ? 'subtest' : 'individual';
      const creditId = mode === 'individual' ? parseCreditId(req.body?.creditId) : null;

      if (mode === 'individual' && (!creditId || Number.isNaN(creditId))) {
        return res.status(400).json({ error: 'Invalid creditId in test submission.' });
      }

      const questionIds = req.body?.questionIds;
      if (!Array.isArray(questionIds) || questionIds.length === 0) {
        return res.status(400).json({ error: 'questionIds must be a non-empty array.' });
      }

      const answers =
        req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};

      const uniqueIds = Array.from(new Set(questionIds.map((id) => String(id))));
      const questionsCol = await getQuestionsCol();
      const docs = await questionsCol.find({ _id: { $in: toMongoIds(uniqueIds) } }).toArray();

      if (docs.length === 0) {
        return res.status(404).json({ error: 'No matching questions found for submission.' });
      }

      const docsById = new Map(docs.map((d) => [String(d._id), d]));
      const validSubmittedIds = uniqueIds.filter((id) => docsById.has(id));

      const evaluation = evaluateTestSubmission(docsById, validSubmittedIds, answers);
      const modeLabel =
        mode === 'individual'
          ? `Individual Credit Test (Credit ${creditId})`
          : mode === 'subtest'
            ? 'Wrong Questions Subtest'
            : 'All Credits Mixed Test';

      const attemptDoc = {
        createdAt: new Date().toISOString(),
        mode,
        creditId,
        modeLabel,
        questionIds: validSubmittedIds,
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

  // GET /api/test-history
  router.get('/test-history', async (_req, res, next) => {
    try {
      const historyCol = await getHistoryCol();
      const docs = await historyCol
        .find({}, { projection: { resultsSnapshot: 0 } })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();

      return res.json({
        total: docs.length,
        history: docs.map(mapHistorySummary),
      });
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/test-history/:id
  router.get('/test-history/:id', async (req, res, next) => {
    try {
      const rawId = String(req.params.id || '');
      if (!ObjectId.isValid(rawId)) {
        return res.status(400).json({ error: 'Invalid test history ID.' });
      }

      const historyCol = await getHistoryCol();
      const doc = await historyCol.findOne({ _id: new ObjectId(rawId) });
      if (!doc) {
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

  // DELETE /api/test-history/:id
  router.delete('/test-history/:id', async (req, res, next) => {
    try {
      const rawId = String(req.params.id || '');
      if (!ObjectId.isValid(rawId)) {
        return res.status(400).json({ error: 'Invalid test history ID.' });
      }

      const historyCol = await getHistoryCol();
      const del = await historyCol.deleteOne({ _id: new ObjectId(rawId) });
      if (del.deletedCount === 0) {
        return res.status(404).json({ error: 'Test attempt not found.' });
      }

      return res.json({ deleted: true, id: rawId });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/test-history
  router.delete('/test-history', async (_req, res, next) => {
    try {
      const historyCol = await getHistoryCol();
      const del = await historyCol.deleteMany({});
      return res.json({ deletedCount: del.deletedCount });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
