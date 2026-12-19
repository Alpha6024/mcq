import { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Edit3,
  Plus,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import RichQuestionText from './RichQuestionText.jsx';

export function renumberQuestions(items = []) {
  return items.map((q, idx) => ({
    ...q,
    questionNumber: idx + 1,
  }));
}

export function sanitizeQuestionsForImport(items = []) {
  return items
    .filter((q) => !q._rejected)
    .map((q, idx) => ({
      questionNumber: idx + 1,
      question: String(q.question || '').trim(),
      ...(typeof q.codeSnippet === 'string' && q.codeSnippet.trim()
        ? { codeSnippet: q.codeSnippet }
        : {}),
      options: Array.isArray(q.options)
        ? q.options
            .map((o, oIdx) => ({
              key: String(o?.key || String.fromCharCode(65 + oIdx))
                .trim()
                .toUpperCase(),
              text: String(o?.text ?? '').trim(),
            }))
            .filter((o) => o.key && o.text)
        : [],
      correctAnswer: String(q.correctAnswer || '').trim().toUpperCase(),
      ...(Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0
        ? { acceptedAnswers: q.acceptedAnswers }
        : {}),
      ...(typeof q.answerText === 'string' && q.answerText.trim()
        ? { answerText: q.answerText.trim() }
        : {}),
      explanation: String(q.explanation || '').trim(),
      ...(typeof q.questionImageUrl === 'string' && q.questionImageUrl.trim()
        ? { questionImageUrl: q.questionImageUrl.trim() }
        : {}),
      ...(q.sourcePage ? { sourcePage: Number(q.sourcePage) } : {}),
      needsReview: Boolean(q.needsReview),
      ...(typeof q.reviewNote === 'string' && q.reviewNote.trim()
        ? { reviewNote: q.reviewNote.trim() }
        : {}),
    }));
}

export default function QuestionReviewEditor({
  questions = [],
  onChangeQuestions,
  title = 'Preview & Review Questions',
  allowRejectToggle = true,
  allowAddQuestion = true,
}) {
  const [editingIndex, setEditingIndex] = useState(null);
  const [draft, setDraft] = useState(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'review'

  const activeCount = questions.filter((q) => !q._rejected).length;
  const reviewCount = questions.filter((q) => !q._rejected && q.needsReview).length;

  const startEdit = (idx) => {
    const q = questions[idx];
    setEditingIndex(idx);
    setDraft({
      question: q.question || '',
      codeSnippet: q.codeSnippet || '',
      options:
        Array.isArray(q.options) && q.options.length > 0
          ? q.options.map((o) => ({ key: o.key, text: o.text }))
          : [
              { key: 'A', text: '' },
              { key: 'B', text: '' },
              { key: 'C', text: '' },
              { key: 'D', text: '' },
            ],
      correctAnswer: q.correctAnswer || '',
      answerText: q.answerText || '',
      explanation: q.explanation || '',
      needsReview: Boolean(q.needsReview),
      reviewNote: q.reviewNote || '',
      sourcePage: q.sourcePage || null,
    });
  };

  const saveEdit = () => {
    if (editingIndex === null || !draft) return;
    const cleanOptions = draft.options
      .map((o, idx) => ({
        key: String(o.key || String.fromCharCode(65 + idx))
          .trim()
          .toUpperCase(),
        text: String(o.text || '').trim(),
      }))
      .filter((o) => o.key && o.text);

    const next = [...questions];
    next[editingIndex] = {
      ...next[editingIndex],
      question: draft.question.trim(),
      codeSnippet: draft.codeSnippet,
      options: cleanOptions,
      correctAnswer: cleanOptions.some((o) => o.key === draft.correctAnswer)
        ? draft.correctAnswer
        : '',
      answerText: draft.answerText.trim(),
      explanation: draft.explanation.trim(),
      needsReview: Boolean(draft.needsReview),
      reviewNote: draft.needsReview ? draft.reviewNote.trim() : '',
    };
    onChangeQuestions(next);
    setEditingIndex(null);
    setDraft(null);
  };

  const toggleReject = (idx) => {
    const next = [...questions];
    next[idx] = { ...next[idx], _rejected: !next[idx]._rejected };
    onChangeQuestions(next);
  };

  const handleDelete = (idx) => {
    const next = questions.filter((_, i) => i !== idx);
    onChangeQuestions(renumberQuestions(next));
    if (editingIndex === idx) {
      setEditingIndex(null);
      setDraft(null);
    }
  };

  const handleAddBlankQuestion = () => {
    const next = [
      ...questions,
      {
        questionNumber: questions.length + 1,
        question: 'New question text',
        codeSnippet: '',
        options: [
          { key: 'A', text: 'Option A' },
          { key: 'B', text: 'Option B' },
          { key: 'C', text: 'Option C' },
          { key: 'D', text: 'Option D' },
        ],
        correctAnswer: '',
        explanation: '',
        needsReview: true,
        reviewNote: 'Manually added question — verify wording and select correct answer.',
      },
    ];
    onChangeQuestions(next);
    setEditingIndex(next.length - 1);
    setDraft({
      ...next[next.length - 1],
      options: next[next.length - 1].options.map((o) => ({ ...o })),
    });
  };

  const visibleEntries = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => (filterMode === 'review' ? Boolean(q.needsReview) : true));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 sm:text-lg">{title}</h3>
          <p className="text-xs text-slate-600 sm:text-sm">
            Approved: <strong className="text-emerald-700">{activeCount}</strong> / {questions.length}
            {reviewCount > 0 && (
              <>
                {' '}
                • Needs Review: <strong className="text-amber-700">{reviewCount}</strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reviewCount > 0 && (
            <button
              type="button"
              onClick={() => setFilterMode((m) => (m === 'review' ? 'all' : 'review'))}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                filterMode === 'review'
                  ? 'border-amber-500 bg-amber-50 text-amber-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {filterMode === 'review' ? 'Show All' : `Needs Review (${reviewCount})`}
              </span>
            </button>
          )}
          {allowAddQuestion && (
            <button
              type="button"
              onClick={handleAddBlankQuestion}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Question</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 max-h-[560px] space-y-3 overflow-y-auto pr-1">
        {visibleEntries.map(({ q, idx }) => {
          const isEditing = editingIndex === idx;
          const isRejected = Boolean(q._rejected);

          if (isEditing && draft) {
            return (
              <div
                key={`edit-${idx}`}
                className="rounded-xl border-2 border-indigo-400 bg-indigo-50/30 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Editing Question #{idx + 1}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIndex(null);
                        setDraft(null);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      onClick={saveEdit}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Apply</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Question Text
                  </label>
                  <textarea
                    rows={3}
                    value={draft.question}
                    onChange={(e) => setDraft({ ...draft, question: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Code Snippet (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={draft.codeSnippet}
                    onChange={(e) => setDraft({ ...draft, codeSnippet: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-slate-900 p-2.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Options (click radio to mark correct answer)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          options: [
                            ...draft.options,
                            {
                              key: String.fromCharCode(65 + draft.options.length),
                              text: '',
                            },
                          ],
                        })
                      }
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      + Add Option
                    </button>
                  </div>
                  {draft.options.map((opt, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-opt-${idx}`}
                        checked={draft.correctAnswer === opt.key}
                        onChange={() => setDraft({ ...draft, correctAnswer: opt.key })}
                        aria-label={`Mark option ${opt.key} correct`}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <input
                        type="text"
                        value={opt.key}
                        maxLength={4}
                        onChange={(e) => {
                          const nextOpts = [...draft.options];
                          nextOpts[oIdx] = { ...opt, key: e.target.value.toUpperCase() };
                          setDraft({ ...draft, options: nextOpts });
                        }}
                        className="w-12 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs font-bold uppercase"
                      />
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const nextOpts = [...draft.options];
                          nextOpts[oIdx] = { ...opt, text: e.target.value };
                          setDraft({ ...draft, options: nextOpts });
                        }}
                        placeholder={`Option ${opt.key}`}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextOpts = draft.options.filter((_, j) => j !== oIdx);
                          setDraft({ ...draft, options: nextOpts });
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        title="Remove option"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Explanation (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={draft.explanation}
                      onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={draft.needsReview}
                        onChange={(e) =>
                          setDraft({ ...draft, needsReview: e.target.checked })
                        }
                        className="h-4 w-4 accent-amber-600"
                      />
                      <span>Flag for Manual Review</span>
                    </label>
                    {draft.needsReview && (
                      <input
                        type="text"
                        value={draft.reviewNote}
                        onChange={(e) => setDraft({ ...draft, reviewNote: e.target.value })}
                        placeholder="Review note..."
                        className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          }

          return (
            <article
              key={`q-${idx}-${q.questionNumber}`}
              className={`rounded-xl border p-4 transition ${
                isRejected
                  ? 'border-slate-200 bg-slate-100/70 opacity-60'
                  : q.needsReview
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-slate-200 bg-slate-50/40'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-white">
                    Q{idx + 1}
                  </span>
                  {q.sourcePage && (
                    <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      Page {q.sourcePage}
                    </span>
                  )}
                  {q.needsReview && !isRejected && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      Needs Review
                    </span>
                  )}
                  {isRejected && (
                    <span className="rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                      Excluded
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEdit(idx)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  {allowRejectToggle && (
                    <button
                      type="button"
                      onClick={() => toggleReject(idx)}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                        isRejected
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isRejected ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(idx)}
                    className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-red-200 bg-white px-2 text-red-600 hover:bg-red-50"
                    title="Delete question"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {q.needsReview && q.reviewNote && !isRejected && (
                <p className="mt-2 rounded-lg bg-amber-100/80 px-3 py-1.5 text-xs text-amber-900">
                  {q.reviewNote}
                </p>
              )}

              <div className="mt-2.5 text-sm font-medium text-slate-900">
                <RichQuestionText
                  text={q.question}
                  codeSnippet={q.codeSnippet}
                  questionImageUrl={q.questionImageUrl}
                />
              </div>

              {Array.isArray(q.options) && q.options.length > 0 ? (
                <ul className="mt-2.5 space-y-1.5">
                  {q.options.map((opt) => {
                    const isCorrect = q.correctAnswer === opt.key;
                    return (
                      <li
                        key={opt.key}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs sm:text-sm ${
                          isCorrect
                            ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <span className="font-bold">{opt.key}.</span>
                        <span className="flex-1">{opt.text}</span>
                        {isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      </li>
                    );
                  })}
                </ul>
              ) : q.answerText ? (
                <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                  <strong>Answer:</strong> {q.answerText}
                </p>
              ) : null}

              {q.explanation && (
                <p className="mt-2 text-xs text-slate-600">
                  <strong>Explanation:</strong> {q.explanation}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
