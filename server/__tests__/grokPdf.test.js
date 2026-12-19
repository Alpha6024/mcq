import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';
import {
  extractQuestionsFromPdfWithGrok,
  parseRateLimitDurationMs,
  buildAdaptivePageBatches,
} from '../utils/grokPdfExtractor.js';

function createMockCol(initialDocs = []) {
  const docs = initialDocs.map((d) => ({ ...d }));
  return {
    _docs: docs,
    async countDocuments() {
      return docs.length;
    },
    find() {
      return {
        sort() {
          return this;
        },
        async toArray() {
          return docs.map((d) => ({ ...d }));
        },
      };
    },
    async findOne(filter) {
      return (
        docs.find((d) =>
          Object.entries(filter).every(([k, v]) => String(d[k]) === String(v))
        ) || null
      );
    },
    async insertOne(doc) {
      const _id = doc._id || new ObjectId();
      docs.push({ ...doc, _id });
      return { insertedId: _id };
    },
    async updateOne(filter, update) {
      const target = docs.find((d) =>
        Object.entries(filter).every(([k, v]) => String(d[k]) === String(v))
      );
      if (!target) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) Object.assign(target, update.$set);
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
}

describe('Phase 5: Grok PDF-to-MCQ Extraction Pipeline', () => {
  it('extracts MCQs across pages, preserves code snippets & duplicates, and flags missing answers / image pages for review', async () => {
    const fakePdfBuffer = Buffer.from('%PDF-1.4\n...mock-content...', 'ascii');

    const mockExtractPages = async () => ({
      numPages: 2,
      pages: [
        {
          pageNumber: 1,
          text: '1. What does console.log(2+2) output?\nA) 4\nB) 22\nAnswer: A',
          hasImages: false,
          isLowText: false,
        },
        {
          pageNumber: 2,
          text: '2. Identify the output of the diagram shown below.\nA) Tree\nB) Graph',
          hasImages: true,
          isLowText: false,
        },
      ],
    });

    const mockFetch = async (_url, opts) => {
      expect(opts.headers.Authorization).toBe('Bearer secret-grok-key');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: [
                      {
                        questionNumber: 1,
                        question: 'What does console.log(2+2) output?',
                        codeSnippet: 'console.log(2 + 2);',
                        options: [
                          { key: 'A', text: '4' },
                          { key: 'B', text: '22' },
                        ],
                        correctAnswer: 'A',
                        explanation: 'Arithmetic addition yields 4.',
                        sourcePage: 1,
                        needsReview: false,
                      },
                      {
                        questionNumber: 2,
                        question: 'Identify the output of the diagram shown below.',
                        options: [
                          { key: 'A', text: 'Tree' },
                          { key: 'B', text: 'Graph' },
                        ],
                        correctAnswer: '',
                        sourcePage: 2,
                        needsReview: false,
                      },
                    ],
                  }),
                },
              },
            ],
          };
        },
      };
    };

    const result = await extractQuestionsFromPdfWithGrok(
      fakePdfBuffer,
      { bankName: 'JS Quiz', subject: 'JavaScript' },
      {
        fetchImpl: mockFetch,
        grokConfig: { apiKey: 'secret-grok-key', model: 'grok-3-mini' },
        extractPagesFn: mockExtractPages,
      }
    );

    expect(result.totalPages).toBe(2);
    expect(result.totalExtracted).toBe(2);
    expect(result.imagePages).toEqual([2]);
    expect(result.needsReviewCount).toBe(1);

    // First question extracted cleanly with codeSnippet preserved
    expect(result.questions[0].codeSnippet).toBe('console.log(2 + 2);');
    expect(result.questions[0].correctAnswer).toBe('A');
    expect(result.questions[0].needsReview).toBe(false);

    // Second question automatically flagged for manual review (missing answer + image page)
    expect(result.questions[1].correctAnswer).toBe('');
    expect(result.questions[1].needsReview).toBe(true);
    expect(result.questions[1].reviewNote).toMatch(/answer|image/i);
  });

  it('auto-routes gsk_ keys to Groq endpoint & model cleanly', async () => {
    const fakePdfBuffer = Buffer.from('%PDF-1.4\n...mock...', 'ascii');
    let calledUrl = '';
    let calledModel = '';

    await extractQuestionsFromPdfWithGrok(
      fakePdfBuffer,
      { bankName: 'Groq Test' },
      {
        grokConfig: { apiKey: 'gsk_demo_groq_key_12345' },
        extractPagesFn: async () => ({
          numPages: 1,
          pages: [{ pageNumber: 1, text: '1. Capital of India?\nA) Delhi\nAnswer: A', hasImages: false, isLowText: false }],
        }),
        fetchImpl: async (url, opts) => {
          calledUrl = url;
          calledModel = JSON.parse(opts.body).model;
          return {
            ok: true,
            status: 200,
            async json() {
              return { choices: [{ message: { content: JSON.stringify({ questions: [] }) } }] };
            },
          };
        },
      }
    );

    expect(calledUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(calledModel).toBe('openai/gpt-oss-120b');
  });

  it('parses Groq rate-limit durations, chunks pages under 8K TPM, rotates models, and retries 429 cleanly', async () => {
    expect(parseRateLimitDurationMs('2')).toBe(2000);
    expect(parseRateLimitDurationMs('7.66s')).toBe(7660);
    expect(parseRateLimitDurationMs('2m59.56s')).toBe(179560);

    const largePages = [
      { pageNumber: 1, text: 'A'.repeat(3500), isLowText: false, hasImages: false },
      { pageNumber: 2, text: 'B'.repeat(3500), isLowText: false, hasImages: false },
      { pageNumber: 3, text: 'C'.repeat(1000), isLowText: false, hasImages: false },
    ];
    const batches = buildAdaptivePageBatches(largePages, { isGroqKey: true });
    expect(batches).toHaveLength(2); // Page 1 alone, then Pages 2+3 together (<5200 chars)

    const fakePdfBuffer = Buffer.from('%PDF-1.4\n...mock...', 'ascii');
    const calls = [];
    const sleeps = [];
    const progressEvents = [];

    const result = await extractQuestionsFromPdfWithGrok(
      fakePdfBuffer,
      { bankName: 'Rate Limit Test' },
      {
        grokConfig: { apiKey: 'gsk_demo_groq_key_12345' },
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
        onProgress: (evt) => {
          progressEvents.push(evt);
        },
        extractPagesFn: async () => ({
          numPages: 3,
          pages: largePages,
        }),
        fetchImpl: async (_url, opts) => {
          const parsed = JSON.parse(opts.body);
          calls.push(parsed.model);

          // First attempt hits 429 -> should rotate from gpt-oss-120b to qwen3.8-27b!
          if (calls.length === 1) {
            return {
              ok: false,
              status: 429,
              headers: new Headers({ 'retry-after': '4', 'x-ratelimit-reset-tokens': '5s' }),
              async text() {
                return 'Rate limit';
              },
            };
          }

          // Second attempt succeeds with low remaining tokens -> triggers proactive sleep before batch 2
          if (calls.length === 2) {
            return {
              ok: true,
              status: 200,
              headers: new Headers({
                'x-ratelimit-remaining-tokens': '1200',
                'x-ratelimit-reset-tokens': '6.5s',
              }),
              async json() {
                return {
                  choices: [
                    {
                      message: {
                        content: JSON.stringify({
                          questions: [
                            {
                              questionNumber: 1,
                              question: 'Q1?',
                              options: [{ key: 'A', text: 'Yes' }],
                              correctAnswer: 'A',
                              sourcePage: 1,
                            },
                          ],
                        }),
                      },
                    },
                  ],
                };
              },
            };
          }

          // Batch 2 succeeds cleanly
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'x-ratelimit-remaining-tokens': '6000' }),
            async json() {
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        questions: [
                          {
                            questionNumber: 2,
                            question: 'Q2?',
                            options: [{ key: 'A', text: 'No' }],
                            correctAnswer: 'A',
                            sourcePage: 2,
                          },
                        ],
                      }),
                    },
                  },
                ],
              };
            },
          };
        },
      }
    );

    expect(calls).toEqual([
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
      'openai/gpt-oss-120b',
    ]);
    expect(sleeps[0]).toBe(6850); // 6.5s + 350ms proactive reset wait
    expect(result.totalExtracted).toBe(2);
    expect(progressEvents[0].stage).toBe('reading');
    expect(progressEvents.some((e) => e.stage === 'rate_limit_wait')).toBe(true);
    expect(progressEvents[progressEvents.length - 1].stage).toBe('complete');
    expect(progressEvents[progressEvents.length - 1].percent).toBe(100);
    expect(progressEvents[progressEvents.length - 1].extractedSoFar).toBe(2);
  });

  it('rejects invalid non-PDF file buffers cleanly', async () => {
    await expect(
      extractQuestionsFromPdfWithGrok(
        Buffer.from('NOT_A_PDF_FILE', 'utf8'),
        {},
        { grokConfig: { apiKey: 'test-key', model: 'grok-3-mini' } }
      )
    ).rejects.toThrow(/Invalid PDF/i);
  });

  it('protects POST /api/banks/extract-pdf with authentication and rejects unauthenticated requests', async () => {
    const app = createApp({
      getPlatformUsersCol: async () => createMockCol([]),
      getCreditsCol: async () => createMockCol([]),
      getCollection: async () => createMockCol([]),
      getHistoryCol: async () => createMockCol([]),
      getSessionsCol: async () => createMockCol([]),
      getAuditCol: async () => createMockCol([]),
      getUsersCol: async () => createMockCol([]),
      getUserSessionsCol: async () => createMockCol([]),
      verifyAccessToken: async () => null,
      extractPdfWithGrok: async () => ({ questions: [] }),
      serveStatic: false,
    });

    const status = await new Promise((resolve, reject) => {
      const req = new EventEmitter();
      req.method = 'POST';
      req.url = '/api/banks/extract-pdf';
      req.originalUrl = '/api/banks/extract-pdf';
      req.headers = {};
      req.socket = {};

      const res = new EventEmitter();
      res.statusCode = 200;
      res.setHeader = () => {};
      res.getHeader = () => undefined;
      res.status = (c) => {
        res.statusCode = c;
        return res;
      };
      res.json = (data) => resolve({ status: res.statusCode, data });
      res.send = (data) => resolve({ status: res.statusCode, data });

      app.handle(req, res, (err) => (err ? reject(err) : resolve({ status: 404 })));
    });

    expect(status.status).toBe(401);
  });
});
