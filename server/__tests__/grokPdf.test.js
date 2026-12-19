import { describe, it, expect, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { ObjectId } from 'mongodb';
import { createApp } from '../app.js';
import { extractQuestionsFromPdfWithGrok } from '../utils/grokPdfExtractor.js';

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
