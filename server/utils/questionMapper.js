/**
 * Fisher-Yates shuffle returning a new array without mutating input.
 */
export function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) return [];
  return rawOptions
    .map((opt, idx) => {
      if (!opt || typeof opt !== 'object') return null;
      const key = String(opt.key ?? opt.id ?? String.fromCharCode(65 + idx))
        .trim()
        .toUpperCase();
      return {
        key,
        id: key,
        text: String(opt.text ?? ''),
      };
    })
    .filter(Boolean);
}

function normalizeAcceptedAnswers(doc) {
  const accepted = new Set();
  if (Array.isArray(doc.acceptedAnswers)) {
    for (const ans of doc.acceptedAnswers) {
      const cleaned = String(ans || '').trim().toUpperCase();
      if (cleaned) accepted.add(cleaned);
    }
  }
  if (doc.correctAnswer) {
    const primary = String(doc.correctAnswer).trim().toUpperCase();
    if (primary) accepted.add(primary);
  }
  return Array.from(accepted);
}

function buildImagesArray(doc) {
  const imgs = [];
  if (doc.questionImageUrl && typeof doc.questionImageUrl === 'string') {
    imgs.push(doc.questionImageUrl);
  }
  if (Array.isArray(doc.images)) {
    for (const img of doc.images) {
      if (typeof img === 'string' && img && !imgs.includes(img)) {
        imgs.push(img);
      }
    }
  }
  return imgs;
}

/**
 * Public quiz representation: NEVER includes correctAnswer, acceptedAnswers,
 * answerText, or explanation before test submission.
 */
export function mapQuestionForQuiz(doc) {
  const options = normalizeOptions(doc.options);
  const images = buildImagesArray(doc);

  return {
    id: String(doc._id),
    creditId: Number(doc.creditId),
    questionNumber: Number(doc.questionNumber) || 0,
    question: String(doc.question ?? doc.questionText ?? ''),
    codeSnippet: String(doc.codeSnippet ?? ''),
    options,
    hasOptions: options.length > 0,
    questionImageUrl: doc.questionImageUrl || '',
    images,
    sourcePage: doc.sourcePage ?? null,
    needsReview: Boolean(doc.needsReview),
    reviewNote: doc.reviewNote ? String(doc.reviewNote) : '',
  };
}

/**
 * Management & post-submission representation: includes answer keys and explanations.
 */
export function mapQuestionForManagement(doc) {
  const base = mapQuestionForQuiz(doc);
  const acceptedAnswers = normalizeAcceptedAnswers(doc);
  const primaryAnswer = doc.correctAnswer
    ? String(doc.correctAnswer).trim().toUpperCase()
    : acceptedAnswers[0] || '';

  return {
    ...base,
    correctAnswer: primaryAnswer,
    acceptedAnswers,
    answerText: doc.answerText ? String(doc.answerText) : '',
    explanation: doc.explanation ? String(doc.explanation) : '',
  };
}

/**
 * Evaluate submitted test answers exclusively on the backend.
 * Scoring: 1 mark per correct answer, 0 for incorrect or unanswered, no negative marking.
 */
export function evaluateTestSubmission(questionDocsById, submittedQuestionIds, answersMap = {}) {
  const totalQuestions = submittedQuestionIds.length;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const evaluatedItems = [];

  for (let index = 0; index < submittedQuestionIds.length; index += 1) {
    const qId = String(submittedQuestionIds[index]);
    const doc = questionDocsById.get(qId);
    if (!doc) continue;

    const fullQuestion = mapQuestionForManagement(doc);
    const validKeys = new Set(fullQuestion.options.map((o) => o.key));
    const acceptedSet = new Set(fullQuestion.acceptedAnswers);

    const rawSelected = answersMap && typeof answersMap === 'object' ? answersMap[qId] : '';
    const selectedOption =
      typeof rawSelected === 'string' && validKeys.has(rawSelected.trim().toUpperCase())
        ? rawSelected.trim().toUpperCase()
        : '';

    const hasOptions = fullQuestion.options.length > 0;
    const hasAnswerKey = acceptedSet.size > 0;

    let status = 'unanswered';
    if (!hasOptions || !selectedOption) {
      unansweredCount += 1;
      status = 'unanswered';
    } else if (hasAnswerKey && acceptedSet.has(selectedOption)) {
      correctCount += 1;
      status = 'correct';
    } else {
      wrongCount += 1;
      status = 'wrong';
    }

    evaluatedItems.push({
      index,
      question: fullQuestion,
      selectedOption,
      correctAnswer: fullQuestion.correctAnswer,
      acceptedAnswers: fullQuestion.acceptedAnswers,
      answerText: fullQuestion.answerText,
      status,
      isUnanswerable: !hasOptions,
    });
  }

  const effectiveTotal = evaluatedItems.length;
  const percentage =
    effectiveTotal > 0 ? Math.round((correctCount / effectiveTotal) * 10000) / 100 : 0;

  return {
    totalQuestions: effectiveTotal,
    correctCount,
    wrongCount,
    incorrectCount: wrongCount,
    unansweredCount,
    marks: correctCount,
    maxMarks: effectiveTotal,
    percentage,
    evaluatedItems,
    wrongAndUnansweredItems: evaluatedItems.filter((item) => item.status !== 'correct'),
  };
}
