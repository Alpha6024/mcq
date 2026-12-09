import { useState, useEffect, useCallback } from 'react';
import { Trash2, CheckCircle2, AlertCircle, Loader2, Database } from 'lucide-react';
import {
  adminFetchCreditQuestionsApi,
  adminDeleteQuestionApi,
} from '../../api/client.js';
import RichQuestionText from '../../components/RichQuestionText.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';

export default function AdminQuestionBankPage({
  creditsList = [],
  initialCollection = '',
  onQuestionsChanged,
  onAdminAuthExpired,
}) {
  const [selectedCollection, setSelectedCollection] = useState(
    initialCollection || creditsList[0]?.collectionName || ''
  );
  const [questions, setQuestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (initialCollection) {
      setSelectedCollection(initialCollection);
    } else if (!selectedCollection && creditsList.length > 0) {
      setSelectedCollection(creditsList[0].collectionName);
    }
  }, [initialCollection, creditsList, selectedCollection]);

  const loadQuestions = useCallback(async () => {
    if (!selectedCollection) {
      setQuestions([]);
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const data = await adminFetchCreditQuestionsApi(selectedCollection);
      setQuestions(data.questions || []);
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }
      setError(err?.message || 'Failed to load questions.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedCollection, onAdminAuthExpired]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const handleConfirmDeleteQuestion = async () => {
    if (!deleteTarget) return;
    const q = deleteTarget;
    setDeleteTarget(null);
    setIsDeleting(true);
    setError('');
    try {
      await adminDeleteQuestionApi(selectedCollection, q.questionNumber, q.id);
      await loadQuestions();
      await onQuestionsChanged?.();
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }
      setError(err?.message || 'Failed to delete question.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Admin Question Bank</h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Select a credit to inspect answer keys, code snippets, images, or delete individual questions.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {questions.length} question{questions.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {creditsList.map((c) => {
            const active = selectedCollection === c.collectionName;
            return (
              <button
                key={c.collectionName}
                type="button"
                onClick={() => setSelectedCollection(c.collectionName)}
                className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {c.displayName} ({c.questionCount ?? c.count ?? 0})
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600 shadow-xs">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          <span>Loading questions...</span>
        </div>
      ) : questions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs">
          <Database className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          No questions in this credit.
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const acceptedList =
              q.acceptedAnswers && q.acceptedAnswers.length > 0
                ? q.acceptedAnswers
                : q.correctAnswer
                  ? [q.correctAnswer]
                  : [];
            const acceptedSet = new Set(acceptedList);

            return (
              <article
                key={q.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                      Question {q.questionNumber}
                    </span>

                    {acceptedList.length > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Correct Answer: {acceptedList.join(', ')}
                      </span>
                    ) : q.answerText ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Answer Text Set
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                        <AlertCircle className="h-3.5 w-3.5" />
                        No Answer Key
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setDeleteTarget(q)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete Question</span>
                  </button>
                </div>

                <div className="mt-3">
                  <RichQuestionText
                    text={q.question}
                    codeSnippet={q.codeSnippet}
                    images={q.images}
                    questionImageUrl={q.questionImageUrl}
                  />
                </div>

                {q.options && q.options.length > 0 ? (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => {
                      const key = opt.key || opt.id;
                      const isCorrect = acceptedSet.has(key);
                      return (
                        <div
                          key={key}
                          className={`flex items-start gap-2 rounded-xl border p-2.5 text-sm ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-slate-50/60 text-slate-800'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                              isCorrect
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white text-slate-700 ring-1 ring-slate-300'
                            }`}
                          >
                            {key}
                          </span>
                          <span className="whitespace-pre-wrap break-words">{opt.text}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
                    {q.answerText ? (
                      <p>
                        <strong>Answer Text:</strong> {q.answerText}
                      </p>
                    ) : (
                      <p className="text-slate-500">No options or answerText provided.</p>
                    )}
                  </div>
                )}

                {q.explanation && (
                  <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700 sm:text-sm">
                    <strong className="text-slate-900">Explanation:</strong> {q.explanation}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Question ${deleteTarget?.questionNumber || ''}?`}
        message={`Are you sure you want to permanently delete Question ${deleteTarget?.questionNumber || ''} from "${selectedCollection}"?`}
        confirmLabel="Delete Question"
        variant="danger"
        onConfirm={handleConfirmDeleteQuestion}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
