import { getGrokConfig } from '../config/env.js';

const MAX_PDF_PAGES = 120;
const PAGES_PER_BATCH = 4;
const XAI_API_URL = 'https://api.x.ai/v1/chat/completions';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

function resolveEndpointAndModel(grokConfig = {}) {
  const apiKey = String(grokConfig.apiKey || '').trim();
  const isGroqKey = apiKey.startsWith('gsk_');
  const apiUrl =
    String(grokConfig.apiUrl || '').trim() ||
    (isGroqKey ? GROQ_API_URL : XAI_API_URL);
  const model =
    String(grokConfig.model || '').trim() ||
    (isGroqKey ? 'openai/gpt-oss-120b' : 'grok-3-mini');
  return { apiKey, apiUrl, model, isGroqKey };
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
    system: `You are a precise MCQ extraction assistant. Extract multiple-choice questions from PDF page text into strict JSON without inventing answers or image content.

Rules:
1. Extract EVERY question found across the provided pages. Preserve original wording and retain duplicate questions if they appear as separate questions.
2. Preserve programming code blocks, HTML/CSS/SQL/Java/JS snippets, indentation, and line breaks inside the "codeSnippet" field.
3. Preserve all options as { "key": "A", "text": "..." }. If a question has no options, use options: [] and put text answer in "answerText" if clearly present.
4. Set "correctAnswer" ONLY when the answer is explicitly stated or unambiguously indicated in the PDF text. If no answer key is visible or if uncertain, set "correctAnswer": "", set "needsReview": true, and explain why in "reviewNote". NEVER guess answers!
5. If a page is tagged [PAGE_CONTAINS_IMAGES] or [LOW_OR_SCANNED_TEXT], or a question refers to a diagram/figure/image/screenshot, set "needsReview": true and note the missing/image dependency in "reviewNote".
6. Include "explanation" only if present in the PDF; otherwise "".
7. Number extracted questions sequentially starting near ${startingQuestionNumber}, and set "sourcePage" to the integer page number.

Return strictly valid JSON matching:
{
  "questions": [
    {
      "questionNumber": 1,
      "question": "Question text",
      "codeSnippet": "",
      "options": [
        { "key": "A", "text": "Option 1" },
        { "key": "B", "text": "Option 2" }
      ],
      "correctAnswer": "A",
      "acceptedAnswers": [],
      "answerText": "",
      "explanation": "",
      "sourcePage": 1,
      "needsReview": false,
      "reviewNote": ""
    }
  ]
}`,
    user: `Question Bank: ${bankName || 'Untitled'}\nSubject/Description: ${subject || 'General'}\n\nExtract all MCQs from these PDF pages:\n\n${formattedPages}`,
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

/**
 * Call xAI Grok Chat Completions API to extract MCQs from parsed PDF pages in safe batches.
 */
export async function extractQuestionsFromPdfWithGrok(
  pdfBuffer,
  { bankName = '', subject = '' } = {},
  {
    fetchImpl = fetch,
    grokConfig = getGrokConfig(),
    extractPagesFn = extractPdfPages,
  } = {}
) {
  const { apiKey, apiUrl, model } = resolveEndpointAndModel(grokConfig);
  if (!apiKey) {
    const err = new Error(
      'GROK_API_KEY is not configured on the backend server.'
    );
    err.statusCode = 503;
    throw err;
  }

  const { numPages, pages } = await extractPagesFn(pdfBuffer);
  const pageInfoMap = new Map(pages.map((p) => [p.pageNumber, p]));

  const textPagesCount = pages.filter((p) => !p.isLowText).length;
  if (textPagesCount === 0) {
    const err = new Error(
      'No selectable text was found in this PDF (it appears to be scanned images only). Try OCR or use the Generate Import Prompt workflow.'
    );
    err.statusCode = 422;
    throw err;
  }

  const allExtracted = [];
  const warnings = [];

  for (let start = 0; start < pages.length; start += PAGES_PER_BATCH) {
    const batchPages = pages.slice(start, start + PAGES_PER_BATCH);
    const hasOnlyBlankPages = batchPages.every((p) => p.isLowText && !p.hasImages);
    if (hasOnlyBlankPages) continue;

    const prompt = buildGrokExtractionPrompt({
      bankName,
      subject,
      batchPages,
      startingQuestionNumber: allExtracted.length + 1,
    });

    const callAiBatch = async (useStrictJsonMode) =>
      fetchImpl(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          ...(useStrictJsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
        }),
      });

    let response = await callAiBatch(true);

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const status = response.status;

      // Retry once without response_format if provider reports json_validate_failed on dense pages
      if (status === 400 && /json/i.test(errBody)) {
        response = await callAiBatch(false);
        if (response.ok) {
          const retryJson = await response.json();
          const retryContent = retryJson?.choices?.[0]?.message?.content || '';
          try {
            const batchQuestions = parseJsonFromGrokContent(retryContent);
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
          continue;
        }
      }

      if (status === 401 || status === 403) {
        const err = new Error('AI API authentication failed. Verify GROK_API_KEY on the server.');
        err.statusCode = 502;
        throw err;
      }
      if (status === 429) {
        const err = new Error('AI API rate limit reached. Please wait a moment and try again.');
        err.statusCode = 429;
        throw err;
      }
      const err = new Error(
        `AI extraction error (HTTP ${status}) on pages ${batchPages[0].pageNumber}-${batchPages[batchPages.length - 1].pageNumber}: ${errBody.slice(0, 180)}`
      );
      err.statusCode = 502;
      throw err;
    }

    const json = await response.json();
    const content = json?.choices?.[0]?.message?.content || '';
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

  return {
    totalPages: numPages,
    totalExtracted: normalized.length,
    needsReviewCount,
    imagePages,
    warnings,
    questions: normalized,
  };
}
