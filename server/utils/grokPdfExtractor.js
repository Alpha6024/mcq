import { getGrokConfig } from '../config/env.js';

const MAX_PDF_PAGES = 120;
const XAI_API_URL = 'https://api.x.ai/v1/chat/completions';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_FALLBACK_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];

function resolveEndpointAndModel(grokConfig = {}) {
  const apiKey = String(grokConfig.apiKey || '').trim();
  const isGroqKey = apiKey.startsWith('gsk_');
  const apiUrl =
    String(grokConfig.apiUrl || '').trim() ||
    (isGroqKey ? GROQ_API_URL : XAI_API_URL);
  const model =
    String(grokConfig.model || '').trim() ||
    (isGroqKey ? 'openai/gpt-oss-120b' : 'grok-3-mini');
  const fallbackModels = isGroqKey
    ? [model, ...GROQ_FALLBACK_MODELS.filter((m) => m !== model)]
    : [model];
  return { apiKey, apiUrl, model, fallbackModels, isGroqKey };
}

/**
 * Parse Groq / HTTP rate-limit duration strings like "2", "7.66s", "2m59.56s", "1h2m3s" into milliseconds.
 */
export function parseRateLimitDurationMs(rawValue) {
  const val = String(rawValue || '').trim().toLowerCase();
  if (!val) return 0;

  if (/^\d+(?:\.\d+)?$/.test(val)) {
    return Math.ceil(Number(val) * 1000);
  }

  let totalMs = 0;
  const hMatch = val.match(/(\d+(?:\.\d+)?)h/);
  const mMatch = val.match(/(\d+(?:\.\d+)?)m(?!s)/);
  const sMatch = val.match(/(\d+(?:\.\d+)?)s/);
  const msMatch = val.match(/(\d+(?:\.\d+)?)ms/);

  if (hMatch) totalMs += Number(hMatch[1]) * 3600_000;
  if (mMatch) totalMs += Number(mMatch[1]) * 60_000;
  if (sMatch) totalMs += Number(sMatch[1]) * 1000;
  if (msMatch) totalMs += Number(msMatch[1]);

  return Math.ceil(totalMs);
}

function getHeaderValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || '';
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === lower) return String(v || '');
  }
  return '';
}

function extractRateLimitState(headers) {
  const retryAfterMs = parseRateLimitDurationMs(getHeaderValue(headers, 'retry-after'));
  const remTokensRaw = getHeaderValue(headers, 'x-ratelimit-remaining-tokens');
  const remRequestsRaw = getHeaderValue(headers, 'x-ratelimit-remaining-requests');
  const resetTokensMs = parseRateLimitDurationMs(
    getHeaderValue(headers, 'x-ratelimit-reset-tokens')
  );
  const resetRequestsMs = parseRateLimitDurationMs(
    getHeaderValue(headers, 'x-ratelimit-reset-requests')
  );

  return {
    retryAfterMs,
    remainingTokens: remTokensRaw !== '' ? Number(remTokensRaw) : null,
    remainingRequests: remRequestsRaw !== '' ? Number(remRequestsRaw) : null,
    resetTokensMs,
    resetRequestsMs,
  };
}

/**
 * Group non-blank PDF pages into token-safe batches so each request fits cleanly inside
 * Groq's 8K TPM per-minute budget while maximizing throughput.
 */
export function buildAdaptivePageBatches(pages, { isGroqKey = false } = {}) {
  const maxPages = isGroqKey ? 2 : 4;
  const maxChars = isGroqKey ? 5200 : 16000;

  const nonBlank = pages.filter((p) => !(p.isLowText && !p.hasImages));
  const batches = [];
  let current = [];
  let currentChars = 0;

  for (const page of nonBlank) {
    const pageLen = String(page.text || '').length;
    const exceedsPages = current.length >= maxPages;
    const exceedsChars = current.length > 0 && currentChars + pageLen > maxChars;

    if (exceedsPages || exceedsChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(page);
    currentChars += pageLen;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

let pdfjsPromise = null;
async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjsPromise;
}

/**
 * Reconstruct readable lines preserving whitespace/indentation from PDF.js text items.
 */
function buildPageLines(items = []) {
  if (!Array.isArray(items) || items.length === 0) return '';

  const rows = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const x = Array.isArray(item.transform) ? item.transform[4] : 0;
    const y = Array.isArray(item.transform) ? item.transform[5] : 0;

    let row = rows.find((r) => Math.abs(r.y - y) <= 3.5);
    if (!row) {
      row = { y, chunks: [] };
      rows.push(row);
    }
    row.chunks.push({ x, str: item.str });
  }

  // Sort top-to-bottom (higher Y first in PDF coordinate space)
  rows.sort((a, b) => b.y - a.y);

  const lines = [];
  for (const row of rows) {
    row.chunks.sort((a, b) => a.x - b.x);
    let line = '';
    let prevEndX = null;
    for (const chunk of row.chunks) {
      if (prevEndX !== null && chunk.x - prevEndX > 6) {
        line += ' ';
      }
      line += chunk.str;
      prevEndX = chunk.x + chunk.str.length * 4;
    }
    if (line.trim() || lines.length > 0) {
      lines.push(line.replace(/\s+$/g, ''));
    }
  }

  return lines.join('\n').trim();
}

/**
 * Extract page text and image-presence metadata from a PDF buffer using PDF.js on Node.
 */
export async function extractPdfPages(pdfBuffer) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length < 5) {
    const err = new Error('Uploaded file is empty or invalid.');
    err.statusCode = 400;
    throw err;
  }

  const header = pdfBuffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    const err = new Error('Invalid PDF file signature. Please upload a valid PDF document.');
    err.statusCode = 400;
    throw err;
  }

  const pdfjsLib = await getPdfJs();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  });

  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  if (numPages === 0) {
    const err = new Error('The PDF contains zero pages.');
    err.statusCode = 400;
    throw err;
  }
  if (numPages > MAX_PDF_PAGES) {
    const err = new Error(
      `PDF has ${numPages} pages, which exceeds the ${MAX_PDF_PAGES}-page automatic processing limit. Split the PDF or use the Generate Import Prompt workflow.`
    );
    err.statusCode = 400;
    throw err;
  }

  const OPS = pdfjsLib.OPS || {};
  const imageOpSet = new Set(
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
      OPS.paintJpegXObject,
    ].filter((v) => v !== undefined)
  );

  const pages = [];
  for (let p = 1; p <= numPages; p += 1) {
    const page = await pdfDoc.getPage(p);
    const textContent = await page.getTextContent();
    const text = buildPageLines(textContent?.items || []);

    let hasImages = false;
    try {
      const opList = await page.getOperatorList();
      if (Array.isArray(opList?.fnArray)) {
        hasImages = opList.fnArray.some((fn) => imageOpSet.has(fn));
      }
    } catch {
      // ignore operator list errors
    }

    pages.push({
      pageNumber: p,
      text,
      hasImages,
      isLowText: text.replace(/\s+/g, '').length < 25,
    });
  }

  return { numPages, pages };
}

function buildGrokExtractionPrompt({
  bankName,
  subject,
  batchPages,
  startingQuestionNumber,
}) {
  const formattedPages = batchPages
    .map((p) => {
      const flags = [];
      if (p.hasImages) flags.push('PAGE_CONTAINS_IMAGES');
      if (p.isLowText) flags.push('LOW_OR_SCANNED_TEXT');
      const flagHeader = flags.length > 0 ? ` [${flags.join(', ')}]` : '';
      return `=== PAGE ${p.pageNumber}${flagHeader} ===\n${p.text || '(No selectable text extracted)'}`;
    })
    .join('\n\n');

  return {
    system: `Extract all MCQs from PDF pages into strict JSON.
Rules:
- Keep original wording and duplicate questions if separate.
- Preserve code formatting/indentation in "codeSnippet".
- options: [{ "key": "A", "text": "..." }] (or [] with "answerText" if unoptioned).
- Set "correctAnswer" ONLY if clearly stated in text; else "", "needsReview": true, and explain in "reviewNote". Never guess answers.
- If [PAGE_CONTAINS_IMAGES], [LOW_OR_SCANNED_TEXT], or visual reference, set "needsReview": true and explain in "reviewNote".
- Number from ${startingQuestionNumber}, include integer "sourcePage" and optional "explanation".
JSON shape: {"questions":[{"questionNumber":1,"question":"","codeSnippet":"","options":[{"key":"A","text":""}],"correctAnswer":"","acceptedAnswers":[],"answerText":"","explanation":"","sourcePage":1,"needsReview":false,"reviewNote":""}]}`,
    user: `Bank: ${bankName || 'Untitled'} (${subject || 'General'})\n\n${formattedPages}`,
  };
}

function parseJsonFromGrokContent(rawContent) {
  const text = String(rawContent || '').trim();
  if (!text) return [];

  // Strip optional markdown code fences
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;

  const parsed = JSON.parse(candidate);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
  return [];
}

function normalizeExtractedQuestion(raw, index, pageInfoMap) {
  const options = Array.isArray(raw?.options)
    ? raw.options
        .map((o, idx) => ({
          key: String(o?.key || String.fromCharCode(65 + idx))
            .trim()
            .toUpperCase(),
          text: String(o?.text || '').trim(),
        }))
        .filter((o) => o.key && o.text)
    : [];

  const optionKeySet = new Set(options.map((o) => o.key));

  let correctAnswer = String(raw?.correctAnswer || '').trim().toUpperCase();
  if (options.length > 0 && correctAnswer && !optionKeySet.has(correctAnswer)) {
    correctAnswer = '';
  }

  const acceptedAnswers = Array.isArray(raw?.acceptedAnswers)
    ? Array.from(
        new Set(
          raw.acceptedAnswers
            .map((a) => String(a || '').trim().toUpperCase())
            .filter((a) => a && (options.length === 0 || optionKeySet.has(a)))
        )
      )
    : [];

  const sourcePage = Number(raw?.sourcePage) || null;
  const pageInfo = sourcePage ? pageInfoMap.get(sourcePage) : null;

  let needsReview = Boolean(raw?.needsReview);
  const notes = [];
  if (typeof raw?.reviewNote === 'string' && raw.reviewNote.trim()) {
    notes.push(raw.reviewNote.trim());
  }

  const qText = String(raw?.question || '').trim();
  if (options.length > 0 && !correctAnswer && acceptedAnswers.length === 0) {
    needsReview = true;
    if (!notes.some((n) => /answer/i.test(n))) {
      notes.push('No confirmed answer key detected in PDF; select correct answer manually.');
    }
  }
  if (pageInfo?.hasImages && /\b(image|diagram|figure|shown below|above figure|screenshot|output of)\b/i.test(qText)) {
    needsReview = true;
    if (!notes.some((n) => /image/i.test(n))) {
      notes.push(`Page ${sourcePage} contains embedded images; verify visual context.`);
    }
  }

  return {
    questionNumber: index + 1,
    question: qText,
    codeSnippet: typeof raw?.codeSnippet === 'string' ? raw.codeSnippet : '',
    options,
    correctAnswer,
    ...(acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
    ...(typeof raw?.answerText === 'string' && raw.answerText.trim()
      ? { answerText: raw.answerText.trim() }
      : {}),
    explanation: typeof raw?.explanation === 'string' ? raw.explanation.trim() : '',
    sourcePage,
    needsReview,
    reviewNote: notes.join(' '),
  };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Call xAI Grok / Groq Chat Completions API to extract MCQs from parsed PDF pages
 * with token-budget batching, proactive header pacing, model fallback, and 429 retry.
 */
export async function extractQuestionsFromPdfWithGrok(
  pdfBuffer,
  { bankName = '', subject = '' } = {},
  {
    fetchImpl = fetch,
    grokConfig = getGrokConfig(),
    extractPagesFn = extractPdfPages,
    sleepFn = defaultSleep,
    onProgress = null,
  } = {}
) {
  const report = (payload) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(payload);
      } catch {
        // ignore progress listener errors
      }
    }
  };

  const { apiKey, apiUrl, fallbackModels, isGroqKey } = resolveEndpointAndModel(grokConfig);
  if (!apiKey) {
    const err = new Error(
      'GROK_API_KEY is not configured on the backend server.'
    );
    err.statusCode = 503;
    throw err;
  }

  report({
    stage: 'reading',
    percent: 8,
    extractedSoFar: 0,
    message: 'Reading PDF pages and detecting images...',
  });

  const { numPages, pages } = await extractPagesFn(pdfBuffer);
  const pageInfoMap = new Map(pages.map((p) => [p.pageNumber, p]));

  const textPagesCount = pages.filter((p) => !p.isLowText).length;
  if (textPagesCount === 0) {
    const err = new Error(
      'No selectable text was found in this PDF (it appears to be scanned images only).'
    );
    err.statusCode = 422;
    throw err;
  }

  const batches = buildAdaptivePageBatches(pages, { isGroqKey });
  report({
    stage: 'parsed',
    percent: 15,
    totalPages: numPages,
    totalBatches: batches.length,
    currentBatch: 0,
    extractedSoFar: 0,
    message: `Prepared ${numPages} page(s) in ${batches.length} AI batch${batches.length === 1 ? '' : 'es'}.`,
  });

  const allExtracted = [];
  const warnings = [];
  let activeModelIdx = 0;

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    const batchPages = batches[bIdx];
    const startPage = batchPages[0].pageNumber;
    const endPage = batchPages[batchPages.length - 1].pageNumber;
    const pageLabel = startPage === endPage ? `page ${startPage}` : `pages ${startPage}–${endPage}`;
    const basePct = 15 + Math.round((bIdx / Math.max(1, batches.length)) * 80);

    report({
      stage: 'extracting',
      percent: basePct,
      totalPages: numPages,
      totalBatches: batches.length,
      currentBatch: bIdx + 1,
      extractedSoFar: allExtracted.length,
      message: `Extracting ${pageLabel} (batch ${bIdx + 1} of ${batches.length})...`,
    });

    const prompt = buildGrokExtractionPrompt({
      bankName,
      subject,
      batchPages,
      startingQuestionNumber: allExtracted.length + 1,
    });

    const sendBatchRequest = async (targetModel, useStrictJsonMode) =>
      fetchImpl(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: targetModel,
          temperature: 0.1,
          ...(useStrictJsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
        }),
      });

    let completedResponse = null;
    let lastRateHeaders = null;

    // Try up to 4 attempts per batch (supports model fallback + retry-after backoff on 429)
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const targetModel = fallbackModels[activeModelIdx % fallbackModels.length];
      let response = await sendBatchRequest(targetModel, true);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const status = response.status;

        if (status === 400 && /json/i.test(errBody)) {
          response = await sendBatchRequest(targetModel, false);
        }

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            const err = new Error('AI API authentication failed. Verify GROK_API_KEY on the server.');
            err.statusCode = 502;
            throw err;
          }

          if (response.status === 429) {
            const rl = extractRateLimitState(response.headers);
            // If another Groq model bucket is available, rotate immediately before sleeping
            if (isGroqKey && fallbackModels.length > 1 && attempt === 0) {
              activeModelIdx = (activeModelIdx + 1) % fallbackModels.length;
              continue;
            }

            const waitMs = Math.max(rl.retryAfterMs, rl.resetTokensMs, 3000);
            if (waitMs > 90_000 || attempt === 3) {
              const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
              const err = new Error(
                `AI rate limit reached (TPM/RPD quota). Wait ~${waitSec}s and try again, or split a very large PDF.`
              );
              err.statusCode = 429;
              throw err;
            }

            const pauseMs = Math.min(waitMs + 400, 65_000);
            report({
              stage: 'rate_limit_wait',
              percent: basePct,
              totalPages: numPages,
              totalBatches: batches.length,
              currentBatch: bIdx + 1,
              extractedSoFar: allExtracted.length,
              message: `AI rate limit pause (~${Math.ceil(pauseMs / 1000)}s) before retrying ${pageLabel}...`,
            });
            await sleepFn(pauseMs);
            continue;
          }

          const finalErrBody = errBody || (await response.text().catch(() => ''));
          const err = new Error(
            `AI extraction error (HTTP ${response.status}) on pages ${batchPages[0].pageNumber}-${batchPages[batchPages.length - 1].pageNumber}: ${finalErrBody.slice(0, 180)}`
          );
          err.statusCode = 502;
          throw err;
        }
      }

      lastRateHeaders = extractRateLimitState(response.headers);
      completedResponse = await response.json();
      break;
    }

    const content = completedResponse?.choices?.[0]?.message?.content || '';
    try {
      const batchQuestions = parseJsonFromGrokContent(content);
      for (const q of batchQuestions) {
        if (q && (String(q.question || '').trim() || String(q.codeSnippet || '').trim())) {
          allExtracted.push(q);
        }
      }
    } catch {
      warnings.push(
        `Pages ${batchPages[0].pageNumber}–${batchPages[batchPages.length - 1].pageNumber} returned partially unreadable formatting and may need manual review.`
      );
    }

    const donePct = 15 + Math.round(((bIdx + 1) / Math.max(1, batches.length)) * 80);
    report({
      stage: 'batch_done',
      percent: donePct,
      totalPages: numPages,
      totalBatches: batches.length,
      currentBatch: bIdx + 1,
      extractedSoFar: allExtracted.length,
      message: `Processed ${pageLabel} (${allExtracted.length} questions extracted so far)...`,
    });

    // Proactive pacing before next batch using Groq rate-limit headers
    if (bIdx < batches.length - 1 && isGroqKey && lastRateHeaders) {
      const lowTokens =
        lastRateHeaders.remainingTokens !== null &&
        !Number.isNaN(lastRateHeaders.remainingTokens) &&
        lastRateHeaders.remainingTokens < 2800;
      const lowRequests =
        lastRateHeaders.remainingRequests !== null &&
        !Number.isNaN(lastRateHeaders.remainingRequests) &&
        lastRateHeaders.remainingRequests <= 1;

      if (lowTokens && lastRateHeaders.resetTokensMs > 0) {
        // Rotate to second model if available, otherwise wait for TPM reset
        if (fallbackModels.length > 1) {
          activeModelIdx = (activeModelIdx + 1) % fallbackModels.length;
        }
        const pauseMs = Math.min(lastRateHeaders.resetTokensMs + 350, 62_000);
        report({
          stage: 'rate_limit_wait',
          percent: donePct,
          totalPages: numPages,
          totalBatches: batches.length,
          currentBatch: bIdx + 1,
          extractedSoFar: allExtracted.length,
          message: `Pacing ~${Math.ceil(pauseMs / 1000)}s for AI token quota reset (${allExtracted.length} questions saved)...`,
        });
        await sleepFn(pauseMs);
      } else if (lowRequests && lastRateHeaders.resetRequestsMs > 0 && lastRateHeaders.resetRequestsMs <= 62_000) {
        const pauseMs = lastRateHeaders.resetRequestsMs + 350;
        report({
          stage: 'rate_limit_wait',
          percent: donePct,
          totalPages: numPages,
          totalBatches: batches.length,
          currentBatch: bIdx + 1,
          extractedSoFar: allExtracted.length,
          message: `Pacing ~${Math.ceil(pauseMs / 1000)}s for AI request quota reset...`,
        });
        await sleepFn(pauseMs);
      } else {
        await sleepFn(1000);
      }
    }
  }

  const imagePages = pages.filter((p) => p.hasImages).map((p) => p.pageNumber);
  if (imagePages.length > 0) {
    warnings.push(
      `Images/diagrams detected on PDF page(s): ${imagePages.join(', ')}. Review any affected questions carefully.`
    );
  }

  const normalized = allExtracted.map((raw, idx) =>
    normalizeExtractedQuestion(raw, idx, pageInfoMap)
  );

  const needsReviewCount = normalized.filter((q) => q.needsReview).length;

  report({
    stage: 'complete',
    percent: 100,
    totalPages: numPages,
    totalBatches: batches.length,
    currentBatch: batches.length,
    extractedSoFar: normalized.length,
    message: `Complete! Extracted ${normalized.length} questions.`,
  });

  return {
    totalPages: numPages,
    totalExtracted: normalized.length,
    needsReviewCount,
    imagePages,
    warnings,
    questions: normalized,
  };
}
