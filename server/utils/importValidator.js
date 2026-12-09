const ALLOWED_QUESTION_FIELDS = new Set([
  'questionNumber',
  'question',
  'options',
  'correctAnswer',
  'acceptedAnswers',
  'answerText',
  'explanation',
  'codeSnippet',
  'questionImageUrl',
  'images',
  'sourcePage',
  'needsReview',
  'reviewNote',
]);

/**
 * Validate and sanitize a batch of question documents before inserting into MongoDB.
 * Only documented question fields are permitted; arbitrary objects/commands are rejected.
 */
export function validateImportQuestionsBatch(
  rawQuestions,
  { collectionName, existingQuestionNumbers = new Set() } = {}
) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return {
      valid: false,
      errors: ['Import payload must be a non-empty JSON array of question objects.'],
      validDocs: [],
      failedCount: 0,
    };
  }

  if (rawQuestions.length > 2000) {
    return {
      valid: false,
      errors: ['Batch exceeds maximum limit of 2000 questions per import.'],
      validDocs: [],
      failedCount: rawQuestions.length,
    };
  }

  const errors = [];
  const validDocs = [];
  const seenNumbersInBatch = new Set();
  const now = new Date().toISOString();

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const raw = rawQuestions[i];
    const rowLabel = `Item #${i + 1}`;

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${rowLabel}: Must be a JSON object.`);
      continue;
    }

    // Reject undocumented or potentially unsafe fields
    const unknownKeys = Object.keys(raw).filter((k) => !ALLOWED_QUESTION_FIELDS.has(k));
    if (unknownKeys.length > 0) {
      errors.push(`${rowLabel}: Disallowed field(s): ${unknownKeys.join(', ')}.`);
      continue;
    }

    const qNum = Number(raw.questionNumber);
    if (!Number.isInteger(qNum) || qNum <= 0) {
      errors.push(`${rowLabel}: questionNumber must be a positive integer.`);
      continue;
    }

    if (seenNumbersInBatch.has(qNum)) {
      errors.push(`${rowLabel}: Duplicate questionNumber ${qNum} within import batch.`);
      continue;
    }

    if (existingQuestionNumbers.has(qNum)) {
      errors.push(
        `${rowLabel}: questionNumber ${qNum} already exists in "${collectionName}".`
      );
      continue;
    }

    const questionText = typeof raw.question === 'string' ? raw.question.trim() : '';
    const imageUrl =
      typeof raw.questionImageUrl === 'string' ? raw.questionImageUrl.trim() : '';

    if (!questionText && !imageUrl) {
      errors.push(`${rowLabel} (Q${qNum}): Either question text or questionImageUrl is required.`);
      continue;
    }

    // Validate options (optional / variable count)
    let normalizedOptions = [];
    if (raw.options !== undefined) {
      if (!Array.isArray(raw.options)) {
        errors.push(`${rowLabel} (Q${qNum}): options must be an array.`);
        continue;
      }
      let optionError = false;
      const seenOptionKeys = new Set();

      for (let oIdx = 0; oIdx < raw.options.length; oIdx += 1) {
        const opt = raw.options[oIdx];
        if (!opt || typeof opt !== 'object') {
          errors.push(`${rowLabel} (Q${qNum}): Option #${oIdx + 1} must be an object.`);
          optionError = true;
          break;
        }
        const optKey = String(opt.key || opt.id || '')
          .trim()
          .toUpperCase();
        const optText = typeof opt.text === 'string' ? opt.text : String(opt.text ?? '');
        if (!optKey) {
          errors.push(`${rowLabel} (Q${qNum}): Option #${oIdx + 1} is missing a key.`);
          optionError = true;
          break;
        }
        if (seenOptionKeys.has(optKey)) {
          errors.push(`${rowLabel} (Q${qNum}): Duplicate option key "${optKey}".`);
          optionError = true;
          break;
        }
        seenOptionKeys.add(optKey);
        normalizedOptions.push({ key: optKey, text: optText });
      }
      if (optionError) continue;
    }

    const correctAnswer =
      typeof raw.correctAnswer === 'string'
        ? raw.correctAnswer.trim().toUpperCase()
        : '';

    let acceptedAnswers = [];
    if (raw.acceptedAnswers !== undefined) {
      if (!Array.isArray(raw.acceptedAnswers)) {
        errors.push(`${rowLabel} (Q${qNum}): acceptedAnswers must be an array.`);
        continue;
      }
      acceptedAnswers = Array.from(
        new Set(
          raw.acceptedAnswers
            .map((a) => String(a || '').trim().toUpperCase())
            .filter(Boolean)
        )
      );
    }

    const optionKeysSet = new Set(normalizedOptions.map((o) => o.key));
    if (normalizedOptions.length > 0) {
      if (correctAnswer && !optionKeysSet.has(correctAnswer)) {
        errors.push(
          `${rowLabel} (Q${qNum}): correctAnswer "${correctAnswer}" does not match available option keys.`
        );
        continue;
      }
      const badAccepted = acceptedAnswers.filter((a) => !optionKeysSet.has(a));
      if (badAccepted.length > 0) {
        errors.push(
          `${rowLabel} (Q${qNum}): acceptedAnswers (${badAccepted.join(', ')}) do not match available option keys.`
        );
        continue;
      }
    }

    let images = [];
    if (raw.images !== undefined) {
      if (!Array.isArray(raw.images)) {
        errors.push(`${rowLabel} (Q${qNum}): images must be an array.`);
        continue;
      }
      images = raw.images.filter((img) => typeof img === 'string' && img.trim().length > 0);
    }

    seenNumbersInBatch.add(qNum);

    const doc = {
      collectionName,
      questionNumber: qNum,
      question: questionText,
      codeSnippet: typeof raw.codeSnippet === 'string' ? raw.codeSnippet : '',
      options: normalizedOptions,
      correctAnswer,
      ...(acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
      ...(typeof raw.answerText === 'string' && raw.answerText.trim()
        ? { answerText: raw.answerText.trim() }
        : {}),
      explanation: typeof raw.explanation === 'string' ? raw.explanation.trim() : '',
      ...(imageUrl ? { questionImageUrl: imageUrl } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(raw.sourcePage !== undefined && raw.sourcePage !== null
        ? { sourcePage: Number(raw.sourcePage) || null }
        : {}),
      ...(raw.needsReview !== undefined ? { needsReview: Boolean(raw.needsReview) } : {}),
      ...(typeof raw.reviewNote === 'string' && raw.reviewNote.trim()
        ? { reviewNote: raw.reviewNote.trim() }
        : {}),
      createdAt: now,
    };

    validDocs.push(doc);
  }

  return {
    valid: errors.length === 0 && validDocs.length > 0,
    errors,
    validDocs,
    failedCount: rawQuestions.length - validDocs.length,
  };
}
