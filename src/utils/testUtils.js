/**
 * Fisher-Yates shuffle returning a new array without mutating the source.
 */
export function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Build a fresh, deduplicated list of test questions for the chosen mode.
 * Does not mutate the original question bank.
 */
export function buildTestQuestions(allQuestions, { mode, credit }) {
  const seenIds = new Set();
  const cloneQuestion = (q) => ({
    ...q,
    options: (q.options || []).map((opt) => ({ ...opt })),
    images: [...(q.images || [])],
  });

  if (mode === 'credit') {
    const numericCredit = Number(credit);
    return allQuestions
      .filter((q) => {
        if (q.credit !== numericCredit || seenIds.has(q.id)) return false;
        seenIds.add(q.id);
        return true;
      })
      .sort((a, b) => (a.questionNumber || 0) - (b.questionNumber || 0))
      .map(cloneQuestion);
  }

  // Mode B: All Credits Mixed Test
  const uniqueQuestions = [];
  for (const q of allQuestions) {
    if (!seenIds.has(q.id)) {
      seenIds.add(q.id);
      uniqueQuestions.push(cloneQuestion(q));
    }
  }
  return shuffleArray(uniqueQuestions);
}

/**
 * Evaluate a completed test attempt.
 * 1 question = 1 mark, no negative marking.
 */
export function evaluateTestAttempt(questions, answersMap) {
  const totalQuestions = questions.length;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const evaluatedItems = questions.map((q, index) => {
    const selectedOption = answersMap[q.id] || '';
    const correctOption = q.correctOption || '';
    const isAnswered = Boolean(selectedOption);
    const hasAnswerKey = Boolean(correctOption);

    let status = 'unanswered';
    if (!isAnswered) {
      unansweredCount += 1;
      status = 'unanswered';
    } else if (hasAnswerKey && selectedOption === correctOption) {
      correctCount += 1;
      status = 'correct';
    } else {
      wrongCount += 1;
      status = 'wrong';
    }

    return {
      index,
      question: q,
      selectedOption,
      correctOption,
      status,
    };
  });

  const percentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 10000) / 100 : 0;

  return {
    totalQuestions,
    correctCount,
    wrongCount,
    unansweredCount,
    marks: correctCount,
    maxMarks: totalQuestions,
    percentage,
    evaluatedItems,
    wrongAndUnansweredItems: evaluatedItems.filter((item) => item.status !== 'correct'),
  };
}
