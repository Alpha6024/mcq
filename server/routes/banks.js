import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { ObjectId } from 'mongodb';
import { isValidCollectionName, RESERVED_COLLECTIONS } from '../db/mongo.js';
import { validateImportQuestionsBatch } from '../utils/importValidator.js';
import { mapQuestionForManagement } from '../utils/questionMapper.js';
import {
  canManageBank,
  normalizeVisibility,
  resolveUniqueCollectionName,
} from '../utils/bankAccess.js';
import { extractQuestionsFromPdfWithGrok } from '../utils/grokPdfExtractor.js';

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file?.mimetype || '').toLowerCase();
    const origName = String(file?.originalname || '').toLowerCase();
    if (mime === 'application/pdf' || origName.endsWith('.pdf')) {
      cb(null, true);
    } else {
      const err = new Error('Only PDF files (.pdf) are allowed.');
      err.statusCode = 400;
      cb(err);
    }
  },
});

function mapBankSummary(doc, liveCount = null) {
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
    questionCount: liveCount !== null ? liveCount : Number(doc.questionCount) || 0,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || doc.createdAt || null,
    lastImportedAt: doc.lastImportedAt || doc.updatedAt || doc.createdAt || null,
  };
}

/**
 * Authenticated Question Bank Management Router (/api/banks).
 * Enforces RBAC + resource ownership on every endpoint.
 */
export function createBanksRouter({
  getDb,
  getCreditsCol,
  getCollection,
  requireAuth,
  extractPdfWithGrok = extractQuestionsFromPdfWithGrok,
}) {
  const router = express.Router();

  // Protect all /api/banks endpoints with verified authentication
  router.use(requireAuth);

  // POST /api/banks/extract-pdf - Upload PDF and extract MCQs using backend Grok API (returns preview only)
  router.post(
    '/extract-pdf',
    (req, res, next) => {
      uploadPdf.single('pdf')(req, res, (err) => {
        if (err) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
              error: 'PDF exceeds the maximum allowed size of 15 MB.',
            });
          }
          return res.status(err.statusCode || 400).json({
            error: err.message || 'Invalid PDF upload.',
          });
        }
        return next();
      });
    },
    async (req, res, next) => {
      const wantsStream = req.query?.stream === '1';

      if (!req.file?.buffer) {
        return res.status(400).json({ error: 'Please select a PDF file to process.' });
      }

      const bankName = String(req.body?.displayName || req.file.originalname || '').trim();
      const subject = String(req.body?.description || req.body?.category || '').trim();

      if (wantsStream) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.flushHeaders?.();

        const sendLine = (obj) => {
          if (!res.writableEnded) {
            res.write(`${JSON.stringify(obj)}\n`);
          }
        };

        try {
          const result = await extractPdfWithGrok(
            req.file.buffer,
            { bankName, subject },
            {
              onProgress: (progress) => sendLine({ type: 'progress', ...progress }),
            }
          );
          sendLine({ type: 'result', data: result });
          return res.end();
        } catch (err) {
          sendLine({
            type: 'error',
            status: err?.statusCode || 500,
            error: err?.message || 'Automatic PDF extraction failed.',
          });
          return res.end();
        }
      }

      try {
        const result = await extractPdfWithGrok(req.file.buffer, {
          bankName,
          subject,
        });

        return res.json(result);
      } catch (err) {
        if (err?.statusCode) {
          return res.status(err.statusCode).json({ error: err.message });
        }
        return next(err);
      }
    }
  );

  // GET /api/banks/mine - Individual user's created question banks & stats
  router.get('/mine', async (req, res, next) => {
    try {
      const creditsCol = await getCreditsCol();
      const allMeta = await creditsCol.find({ ownerUserId: req.authUser.userId }).toArray();

      const enriched = await Promise.all(
        allMeta.map(async (meta) => {
          if (!isValidCollectionName(meta.collectionName)) {
            return mapBankSummary(meta, 0);
          }
          const col = await getCollection(meta.collectionName);
          const count = await col.countDocuments({});
          return mapBankSummary(meta, count);
        })
      );

      enriched.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      const totalBanks = enriched.length;
      const totalQuestions = enriched.reduce((sum, b) => sum + b.questionCount, 0);
      const publicCount = enriched.filter((b) => b.visibility === 'PUBLIC').length;
      const privateCount = enriched.filter((b) => b.visibility === 'PRIVATE').length;

      return res.json({
        stats: {
          totalBanks,
          totalQuestions,
          publicCount,
          privateCount,
        },
        banks: enriched,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/banks - Create a new question bank (with optional initial questions batch)
  router.post('/', async (req, res, next) => {
    try {
      const displayName = String(req.body?.displayName || '').trim();
      const requestedCollectionName = String(req.body?.collectionName || '').trim();
      const category = String(req.body?.category || 'General').trim() || 'General';
      const description = String(req.body?.description || '').trim();
      const visibility = normalizeVisibility(req.body?.visibility);
      const importMethod =
        req.body?.importMethod === 'ai_pdf' ? 'ai_pdf' : 'manual';
      const initialQuestions = Array.isArray(req.body?.questions)
        ? req.body.questions
        : null;

      if (!displayName || displayName.length < 2 || displayName.length > 120) {
        return res.status(400).json({
          error: 'Question bank name must be between 2 and 120 characters.',
        });
      }

      const creditsCol = await getCreditsCol();

      // If caller provided an explicit collectionName and it already exists, reject cleanly
      if (requestedCollectionName) {
        const cleanReqCol = requestedCollectionName.toLowerCase();
        const conflict = await creditsCol.findOne({ collectionName: cleanReqCol });
        if (conflict) {
          return res.status(409).json({
            error: `Collection "${cleanReqCol}" already exists. Choose a different collection name or import into an existing bank.`,
          });
        }
      }

      const collectionName = await resolveUniqueCollectionName({
        displayName,
        requestedCollectionName,
        ownerUserId: req.authUser.userId,
        creditsCol,
      });

      let validatedDocs = [];
      if (initialQuestions && initialQuestions.length > 0) {
        const validation = validateImportQuestionsBatch(initialQuestions, {
          collectionName,
          existingQuestionNumbers: new Set(),
        });
        if (!validation.valid) {
          return res.status(400).json({
            error: 'Question validation failed. Fix the listed issues and try again.',
            validationErrors: validation.errors,
            failedCount: validation.failedCount,
          });
        }
        validatedDocs = validation.validDocs;
      }

      if (getDb) {
        const db = await getDb();
        if (typeof db.listCollections === 'function' && typeof db.createCollection === 'function') {
          const existingCols = await db.listCollections({ name: collectionName }).toArray();
          if (existingCols.length === 0) {
            await db.createCollection(collectionName);
          }
        }
      }

      if (validatedDocs.length > 0) {
        const col = await getCollection(collectionName);
        await col.insertMany(validatedDocs);
      }

      const now = new Date().toISOString();
      const bankDoc = {
        bankId: crypto.randomUUID ? crypto.randomUUID() : `bank_${collectionName}`,
        collectionName,
        displayName,
        category,
        description,
        visibility,
        importMethod,
        ownerUserId: req.authUser.userId,
        ownerUsername: req.authUser.username || req.authUser.fullName || 'User',
        questionCount: validatedDocs.length,
        createdAt: now,
        updatedAt: now,
        lastImportedAt: validatedDocs.length > 0 ? now : null,
      };

      await creditsCol.insertOne(bankDoc);

      return res.status(201).json({
        bank: mapBankSummary(bankDoc, validatedDocs.length),
        insertedCount: validatedDocs.length,
      });
    } catch (err) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return next(err);
    }
  });

  // Helper to load and authorize ownership/admin access for a bank
  async function loadAuthorizedBank(req, res) {
    const collectionName = String(req.params.collectionName || '').trim();
    if (!isValidCollectionName(collectionName)) {
      res.status(400).json({ error: 'Invalid collectionName.' });
      return null;
    }

    const creditsCol = await getCreditsCol();
    const meta = await creditsCol.findOne({ collectionName });
    if (!meta) {
      res.status(404).json({ error: `Question bank "${collectionName}" not found.` });
      return null;
    }

    if (!canManageBank(meta, req.authUser)) {
      res.status(403).json({
        error: 'Forbidden: Only the owner or an administrator can manage this question bank.',
      });
      return null;
    }

    return { creditsCol, meta, collectionName };
  }

  // GET /api/banks/:collectionName/manage - Inspect full questions including answers (Owner/Admin only)
  router.get('/:collectionName/manage', async (req, res, next) => {
    try {
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const col = await getCollection(ctx.collectionName);
      const docs = await col.find({}).sort({ questionNumber: 1, _id: 1 }).toArray();
      const questions = docs.map((doc) => mapQuestionForManagement(doc, ctx.meta));

      return res.json({
        bank: mapBankSummary(ctx.meta, questions.length),
        total: questions.length,
        questions,
      });
    } catch (err) {
      return next(err);
    }
  });

  // PATCH /api/banks/:collectionName - Update bank details or visibility (PUBLIC/PRIVATE)
  router.patch('/:collectionName', async (req, res, next) => {
    try {
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const updates = {
        updatedAt: new Date().toISOString(),
      };

      if (req.body?.displayName !== undefined) {
        const nextName = String(req.body.displayName || '').trim();
        if (nextName.length < 2 || nextName.length > 120) {
          return res.status(400).json({
            error: 'Question bank name must be between 2 and 120 characters.',
          });
        }
        updates.displayName = nextName;
      }

      if (req.body?.category !== undefined) {
        updates.category = String(req.body.category || 'General').trim() || 'General';
      }

      if (req.body?.description !== undefined) {
        updates.description = String(req.body.description || '').trim();
      }

      if (req.body?.visibility !== undefined) {
        updates.visibility = normalizeVisibility(req.body.visibility);
      }

      await ctx.creditsCol.updateOne(
        { collectionName: ctx.collectionName },
        { $set: updates }
      );

      const updatedMeta = await ctx.creditsCol.findOne({ collectionName: ctx.collectionName });
      const col = await getCollection(ctx.collectionName);
      const count = await col.countDocuments({});

      return res.json({
        bank: mapBankSummary(updatedMeta, count),
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/banks/:collectionName/import - Append validated questions into owned bank
  router.post('/:collectionName/import', async (req, res, next) => {
    try {
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const rawQuestions = req.body?.questions;
      const confirmAppend = Boolean(req.body?.confirmAppend);

      if (!Array.isArray(rawQuestions)) {
        return res.status(400).json({
          error: 'Import payload must provide a structured "questions" JSON array.',
        });
      }

      const col = await getCollection(ctx.collectionName);
      const existingDocs = await col
        .find({}, { projection: { questionNumber: 1 } })
        .toArray();

      if (existingDocs.length > 0 && !confirmAppend) {
        return res.status(409).json({
          error: `Question bank "${ctx.meta.displayName}" already contains ${existingDocs.length} questions. Confirm to append new questions.`,
          requiresConfirmation: true,
          existingCount: existingDocs.length,
        });
      }

      const existingNumbers = new Set(existingDocs.map((d) => Number(d.questionNumber)));
      const validation = validateImportQuestionsBatch(rawQuestions, {
        collectionName: ctx.collectionName,
        existingQuestionNumbers: existingNumbers,
      });

      if (!validation.valid) {
        return res.status(400).json({
          error: 'Import validation failed. Fix the listed errors and try again.',
          validationErrors: validation.errors,
          failedCount: validation.failedCount,
        });
      }

      const insertRes = await col.insertMany(validation.validDocs);
      const insertedCount = insertRes?.insertedCount ?? validation.validDocs.length;
      const updatedCount = await col.countDocuments({});
      const now = new Date().toISOString();

      await ctx.creditsCol.updateOne(
        { collectionName: ctx.collectionName },
        {
          $set: {
            questionCount: updatedCount,
            updatedAt: now,
            lastImportedAt: now,
          },
        }
      );

      return res.status(201).json({
        imported: true,
        collectionName: ctx.collectionName,
        insertedCount,
        failedCount: 0,
        totalQuestionsInBank: updatedCount,
      });
    } catch (err) {
      return next(err);
    }
  });

  // PUT /api/banks/:collectionName/questions/:questionId - Edit a single question
  router.put('/:collectionName/questions/:questionId', async (req, res, next) => {
    try {
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const rawId = String(req.params.questionId || '').trim();
      const filter = ObjectId.isValid(rawId)
        ? { _id: new ObjectId(rawId) }
        : { _id: rawId };

      const col = await getCollection(ctx.collectionName);
      const existingDoc = await col.findOne(filter);
      if (!existingDoc) {
        return res.status(404).json({ error: 'Question not found.' });
      }

      const allDocs = await col
        .find({}, { projection: { _id: 1, questionNumber: 1 } })
        .toArray();
      const otherNumbers = new Set(
        allDocs
          .filter((d) => String(d._id) !== String(existingDoc._id))
          .map((d) => Number(d.questionNumber))
      );

      const candidate = {
        questionNumber: Number(req.body?.questionNumber ?? existingDoc.questionNumber),
        question: req.body?.question ?? existingDoc.question,
        options: req.body?.options ?? existingDoc.options ?? [],
        correctAnswer: req.body?.correctAnswer ?? existingDoc.correctAnswer ?? '',
        acceptedAnswers:
          req.body?.acceptedAnswers ?? existingDoc.acceptedAnswers,
        answerText: req.body?.answerText ?? existingDoc.answerText,
        explanation: req.body?.explanation ?? existingDoc.explanation ?? '',
        codeSnippet: req.body?.codeSnippet ?? existingDoc.codeSnippet ?? '',
        questionImageUrl:
          req.body?.questionImageUrl ?? existingDoc.questionImageUrl,
        needsReview:
          req.body?.needsReview !== undefined
            ? Boolean(req.body.needsReview)
            : Boolean(existingDoc.needsReview),
        reviewNote: req.body?.reviewNote ?? existingDoc.reviewNote,
      };

      const validation = validateImportQuestionsBatch([candidate], {
        collectionName: ctx.collectionName,
        existingQuestionNumbers: otherNumbers,
      });

      if (!validation.valid) {
        return res.status(400).json({
          error: validation.errors[0] || 'Question update validation failed.',
          validationErrors: validation.errors,
        });
      }

      const sanitized = validation.validDocs[0];
      delete sanitized.createdAt;
      sanitized.updatedAt = new Date().toISOString();

      await col.updateOne({ _id: existingDoc._id }, { $set: sanitized });
      await ctx.creditsCol.updateOne(
        { collectionName: ctx.collectionName },
        { $set: { updatedAt: sanitized.updatedAt } }
      );

      const updatedDoc = await col.findOne({ _id: existingDoc._id });
      return res.json({
        question: mapQuestionForManagement(updatedDoc, ctx.meta),
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/banks/:collectionName/questions/:questionNumber
  router.delete('/:collectionName/questions/:questionNumber', async (req, res, next) => {
    try {
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const qNum = Number(req.params.questionNumber);
      const qIdParam = req.query?.id ? String(req.query.id).trim() : '';

      const col = await getCollection(ctx.collectionName);
      let delResult = { deletedCount: 0 };

      if (qIdParam) {
        const filter = ObjectId.isValid(qIdParam)
          ? { _id: new ObjectId(qIdParam) }
          : { _id: qIdParam };
        delResult = await col.deleteOne(filter);
      } else if (Number.isInteger(qNum) && qNum > 0) {
        delResult = await col.deleteOne({ questionNumber: qNum });
      } else {
        return res.status(400).json({
          error: 'Valid question id or positive integer questionNumber is required.',
        });
      }

      if ((delResult?.deletedCount || 0) === 0) {
        return res.status(404).json({ error: 'Question not found.' });
      }

      const remainingCount = await col.countDocuments({});
      await ctx.creditsCol.updateOne(
        { collectionName: ctx.collectionName },
        {
          $set: {
            questionCount: remainingCount,
            updatedAt: new Date().toISOString(),
          },
        }
      );

      return res.json({
        deleted: true,
        remainingCount,
      });
    } catch (err) {
      return next(err);
    }
  });

  // DELETE /api/banks/:collectionName
  router.delete('/:collectionName', async (req, res, next) => {
    try {
      if (RESERVED_COLLECTIONS.has(req.params.collectionName)) {
        return res.status(403).json({ error: 'System collections cannot be deleted.' });
      }
      const ctx = await loadAuthorizedBank(req, res);
      if (!ctx) return undefined;

      const col = await getCollection(ctx.collectionName);
      if (typeof col.drop === 'function') {
        try {
          await col.drop();
        } catch (dropErr) {
          if (dropErr?.code !== 26 && !/ns not found/i.test(String(dropErr?.message || ''))) {
            throw dropErr;
          }
        }
      } else if (typeof col.deleteMany === 'function') {
        await col.deleteMany({});
      }

      await ctx.creditsCol.deleteOne({ collectionName: ctx.collectionName });

      return res.json({
        deleted: true,
        collectionName: ctx.collectionName,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
