import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';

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
    async countDocuments(filter = {}) {
      return docs.filter((d) => matchFilter(d, filter)).length;
    },
    aggregate(pipeline) {
      return {
        async toArray() {
          const matchStage = pipeline.find((s) => s.$match);
          const filtered = matchStage
            ? docs.filter((d) => matchFilter(d, matchStage.$match))
            : docs;
          const counts = new Map();
          for (const d of filtered) {
            counts.set(d.creditId, (counts.get(d.creditId) || 0) + 1);
          }
          return Array.from(counts.entries()).map(([_id, count]) => ({ _id, count }));
        },
      };
    },
    find(filter = {}) {
      let result = docs.filter((d) => matchFilter(d, filter));
      return {
        sort(spec) {
          result = [...result].sort((a, b) => {
            if (spec.createdAt === -1) {
              return new Date(b.createdAt) - new Date(a.createdAt);
            }
            if (a.creditId !== b.creditId) return (a.creditId || 0) - (b.creditId || 0);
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
      const _id = new ObjectId();
      docs.push({ ...doc, _id });
      return { insertedId: _id };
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

/**
 * Invoke Express app directly in-memory without opening a TCP socket.
 */
function requestApp(app, method, url, body = null) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json' };
    req.body = body;
    // Skip express.json stream parsing by pre-populating _body
    if (body !== null) {
      req._body = true;
    }

    const res = new EventEmitter();
    res.statusCode = 200;
    const headers = {};
    let chunks = '';
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => headers[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete headers[k.toLowerCase()];
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (payload) => {
      resolve({ status: res.statusCode, data: payload });
      return res;
    };
    res.send = (payload) => {
      const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
      resolve({ status: res.statusCode, data: parsed });
      return res;
    };
    res.end = (chunk) => {
      if (chunk) chunks += String(chunk);
      try {
        resolve({ status: res.statusCode, data: chunks ? JSON.parse(chunks) : {} });
      } catch {
        resolve({ status: res.statusCode, data: chunks });
      }
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

describe('MongoDB API & Security Evaluation', () => {
  let q1Id;
  let q2Id;
  let q3Id;
  let app;

  beforeEach(() => {
    q1Id = new ObjectId();
    q2Id = new ObjectId();
    q3Id = new ObjectId();

    const questionsCol = createMockCollection([
      {
        _id: q1Id,
        creditId: 1,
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
      {
        _id: q2Id,
        creditId: 2,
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
        sourcePage: 2,
      },
      {
        _id: q3Id,
        creditId: 3,
        questionNumber: 1,
        question: 'Unoptioned question example',
        options: [],
        answerText: 'Sample reference answer',
        sourcePage: 3,
      },
    ]);

    const historyCol = createMockCollection([]);
    app = createApp({
      getQuestionsCol: async () => questionsCol,
      getHistoryCol: async () => historyCol,
      serveStatic: false,
    });
  });

  it('computes dynamic credit stats without hardcoding', async () => {
    const res = await requestApp(app, 'GET', '/api/credits/stats');
    expect(res.status).toBe(200);
    expect(res.data.totalQuestions).toBe(3);
    expect(res.data.creditsAvailable).toBe(3);
    expect(res.data.credits.find((c) => c.creditId === 1).count).toBe(1);
    expect(res.data.credits.find((c) => c.creditId === 4).count).toBe(0);
  });

  it('rejects invalid creditId on /api/questions', async () => {
    const res = await requestApp(app, 'GET', '/api/questions?creditId=9');
    expect(res.status).toBe(400);
  });

  it('strips correctAnswer, acceptedAnswers, answerText, and explanation on /api/tests/start', async () => {
    const res = await requestApp(app, 'POST', '/api/tests/start', {
      mode: 'mixed',
    });
    expect(res.status).toBe(200);
    expect(res.data.questions).toHaveLength(3);
    for (const q of res.data.questions) {
      expect(q).not.toHaveProperty('correctAnswer');
      expect(q).not.toHaveProperty('acceptedAnswers');
      expect(q).not.toHaveProperty('answerText');
      expect(q).not.toHaveProperty('explanation');
    }
  });

  it('evaluates answers server-side (including acceptedAnswers and no-option questions) and persists history', async () => {
    const submitRes = await requestApp(app, 'POST', '/api/tests/submit', {
      mode: 'mixed',
      questionIds: [String(q1Id), String(q2Id), String(q3Id)],
      answers: {
        [String(q1Id)]: 'B', // wrong (correct is A)
        [String(q2Id)]: 'B', // correct via acceptedAnswers ['A', 'B']
        // q3Id has no options -> unanswered, 0 marks, not marked wrong
      },
    });

    expect(submitRes.status).toBe(201);
    expect(submitRes.data.evaluation.correctCount).toBe(1);
    expect(submitRes.data.evaluation.wrongCount).toBe(1);
    expect(submitRes.data.evaluation.unansweredCount).toBe(1);
    expect(submitRes.data.evaluation.marks).toBe(1);
    expect(submitRes.data.evaluation.percentage).toBe(33.33);

    const historyList = await requestApp(app, 'GET', '/api/test-history');
    expect(historyList.status).toBe(200);
    expect(historyList.data.history).toHaveLength(1);
    const attemptId = historyList.data.history[0].id;

    const detail = await requestApp(app, 'GET', `/api/test-history/${attemptId}`);
    expect(detail.status).toBe(200);
    expect(detail.data.evaluation.evaluatedItems).toHaveLength(3);
  });

  it('evaluates individual options immediately via /api/tests/check-answer and supports wrong-questions subtest mode', async () => {
    // Immediate check: wrong option for q1 (correct is A)
    const wrongCheck = await requestApp(app, 'POST', '/api/tests/check-answer', {
      questionId: String(q1Id),
      selectedOption: 'B',
    });
    expect(wrongCheck.status).toBe(200);
    expect(wrongCheck.data.isCorrect).toBe(false);
    expect(wrongCheck.data.correctAnswer).toBe('A');

    // Immediate check: correct option via acceptedAnswers ['A', 'B'] on q2
    const rightCheck = await requestApp(app, 'POST', '/api/tests/check-answer', {
      questionId: String(q2Id),
      selectedOption: 'B',
    });
    expect(rightCheck.status).toBe(200);
    expect(rightCheck.data.isCorrect).toBe(true);

    // Start a subtest with only the wrong question (q1Id)
    const subtestStart = await requestApp(app, 'POST', '/api/tests/start', {
      mode: 'subtest',
      questionIds: [String(q1Id)],
    });
    expect(subtestStart.status).toBe(200);
    expect(subtestStart.data.mode).toBe('subtest');
    expect(subtestStart.data.modeLabel).toBe('Wrong Questions Subtest');
    expect(subtestStart.data.questions).toHaveLength(1);
    expect(subtestStart.data.questions[0].id).toBe(String(q1Id));
    expect(subtestStart.data.questions[0]).not.toHaveProperty('correctAnswer');

    // Submit the subtest
    const subtestSubmit = await requestApp(app, 'POST', '/api/tests/submit', {
      mode: 'subtest',
      questionIds: [String(q1Id)],
      answers: { [String(q1Id)]: 'A' },
    });
    expect(subtestSubmit.status).toBe(201);
    expect(subtestSubmit.data.attempt.mode).toBe('subtest');
    expect(subtestSubmit.data.evaluation.marks).toBe(1);
    expect(subtestSubmit.data.evaluation.percentage).toBe(100);
  });
});
