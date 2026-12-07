import { useState, useEffect, useMemo } from 'react';
import {
  Search,
  CheckCircle2,
  AlertCircle,
  Database,
  Loader2,
  Info,
} from 'lucide-react';
import { CREDITS } from '../constants/credits.js';
import { fetchQuestions, searchQuestions } from '../api/client.js';
import RichQuestionText from '../components/RichQuestionText.jsx';

export default function QuestionBankPage({
  creditStats,
  initialCreditFilter = null,
}) {
  const [creditFilter, setCreditFilter] = useState(
    initialCreditFilter ? String(initialCreditFilter) : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [questions, setQuestions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialCreditFilter) {
      setCreditFilter(String(initialCreditFilter));
    }
  }, [initialCreditFilter]);

  useEffect(() => {
    let cancelled = false;
    const trimmedQuery = searchQuery.trim();
    const numericCredit = creditFilter === 'all' ? null : Number(creditFilter);

    const load = async () => {
      setIsLoading(true);
      setError('');
      try {
        const data = trimmedQuery
          ? await searchQuestions(trimmedQuery, numericCredit)
          : await fetchQuestions(numericCredit);
        if (!cancelled) {
          setQuestions(data.questions || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Failed to load questions from MongoDB.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    const timer = setTimeout(load, trimmedQuery ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [creditFilter, searchQuery]);

  const countsByCredit = useMemo(
    () =>
      new Map(
        (creditStats?.credits || []).map((c) => [Number(c.creditId), Number(c.count)])
      ),
    [creditStats]
  );

  const totalAllCredits = creditStats?.totalQuestions ?? 0;
  const selectedTotalCount =
    creditFilter === 'all'
      ? totalAllCredits
      : countsByCredit.get(Number(creditFilter)) ?? questions.length;

  const groupedCredits = useMemo(() => {
    const targetCredits =
      creditFilter === 'all'
        ? CREDITS
        : CREDITS.filter((c) => c.id === Number(creditFilter));

    return targetCredits.map((c) => ({
      ...c,
      totalInCredit: countsByCredit.get(c.id) ?? 0,
      items: questions.filter((q) => q.creditId === c.id),
    }));
  }, [creditFilter, questions, countsByCredit]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Question Bank</h1>
          <p className="mt-1 text-sm text-slate-600">
            Showing{' '}
            <strong className="text-slate-900">{questions.length}</strong>{' '}
            {searchQuery.trim() ? 'matching ' : ''}
            questions
            {creditFilter === 'all'
              ? ` across all credits (Total: ${selectedTotalCount})`
              : ` in Credit ${creditFilter} (Total: ${selectedTotalCount})`}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCreditFilter('all')}
            className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium transition ${
              creditFilter === 'all'
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            All ({totalAllCredits})
          </button>
          {CREDITS.map((c) => {
            const count = countsByCredit.get(c.id) ?? 0;
            const active = creditFilter === String(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCreditFilter(String(c.id))}
                className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {c.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by question text, code snippet, option text, or question number..."
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-600 shadow-xs">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          <span>Loading questions from MongoDB...</span>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedCredits.map((group) => (
            <section
              key={group.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">{group.label}</h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {group.totalInCredit} question{group.totalInCredit === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              {group.items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Database className="h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm text-slate-500">
                    {group.totalInCredit === 0
                      ? `No questions found in ${group.label}.`
                      : 'No questions match your search in this credit.'}
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {group.items.map((q) => {
                    const acceptedSet = new Set(
                      q.acceptedAnswers && q.acceptedAnswers.length > 0
                        ? q.acceptedAnswers
                        : q.correctAnswer
                          ? [q.correctAnswer]
                          : []
                    );

                    return (
                      <article
                        key={q.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 sm:p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                            Q{q.questionNumber}
                          </span>

                          {q.sourcePage != null && (
                            <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                              Page {q.sourcePage}
                            </span>
                          )}

                          {acceptedSet.size > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Correct: {Array.from(acceptedSet).join(', ')}
                            </span>
                          ) : q.answerText ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Answer Text Available
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              <AlertCircle className="h-3.5 w-3.5" />
                              No Answer Key
                            </span>
                          )}

                          {q.needsReview && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                              <Info className="h-3.5 w-3.5" />
                              Needs Review
                            </span>
                          )}
                        </div>

                        {q.reviewNote && (
                          <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                            <strong>Note:</strong> {q.reviewNote}
                          </p>
                        )}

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
                              const optKey = opt.key || opt.id;
                              const isCorrect = acceptedSet.has(optKey);
                              return (
                                <div
                                  key={optKey}
                                  className={`flex items-start gap-2 rounded-xl border p-2.5 text-sm ${
                                    isCorrect
                                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                                      : 'border-slate-200 bg-white text-slate-800'
                                  }`}
                                >
                                  <span
                                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                                      isCorrect
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {optKey}
                                  </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {opt.text || <em className="text-slate-400">Empty</em>}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-600">
                            <p className="font-medium text-slate-700">No selectable options stored for this question.</p>
                            {q.answerText && (
                              <p className="mt-1 text-emerald-800">
                                <strong>Answer:</strong> {q.answerText}
                              </p>
                            )}
                          </div>
                        )}

                        {q.explanation && (
                          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-700">
                            <strong className="text-slate-900">Explanation:</strong> {q.explanation}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
