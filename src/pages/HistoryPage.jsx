import { useState } from 'react';
import { History, RotateCcw, Trash2, PlayCircle, Eye } from 'lucide-react';
import { formatDateTime } from '../utils/formatters.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

export default function HistoryPage({
  currentUser,
  testHistory,
  hasQuestions,
  onViewAttempt,
  onRetakeFromAttempt,
  onDeleteAttempt,
  onClearHistory,
  onStartNewTest,
}) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Test History</h1>
          <p className="mt-1 text-sm text-slate-600">
            {currentUser
              ? `Showing saved test attempts for ${currentUser.username || currentUser.fullName}.`
              : 'Your saved test attempts.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {testHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear History</span>
            </button>
          )}
          <button
            type="button"
            disabled={!hasQuestions}
            onClick={onStartNewTest}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:bg-slate-300"
          >
            <PlayCircle className="h-4 w-4" />
            <span>New Test</span>
          </button>
        </div>
      </div>

      {testHistory.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <History className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">No Test Attempts Yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Complete a practice test to track your marks and percentage over time.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {testHistory.map((attempt) => (
            <article
              key={attempt.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">{attempt.modeLabel}</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      attempt.percentage >= 70
                        ? 'bg-emerald-50 text-emerald-700'
                        : attempt.percentage >= 40
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {attempt.percentage}%
                  </span>
                </div>
                <p className="text-xs text-slate-500 sm:text-sm">
                  {formatDateTime(attempt.createdAt)} • Marks:{' '}
                  <strong className="text-slate-800">
                    {attempt.marks}/{attempt.maxMarks}
                  </strong>{' '}
                  • Correct: {attempt.correctCount}, Wrong:{' '}
                  {attempt.wrongCount ?? attempt.incorrectCount ?? 0}, Unanswered:{' '}
                  {attempt.unansweredCount}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {attempt.hasSnapshot && (
                  <button
                    type="button"
                    onClick={() => onViewAttempt(attempt.id)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-4 w-4" />
                    <span>View Results</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!hasQuestions}
                  onClick={() => onRetakeFromAttempt(attempt)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-50 px-4 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 sm:flex-initial"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Retake</span>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteAttempt(attempt.id)}
                  aria-label="Delete attempt"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear All Test History?"
        message="This will permanently delete all saved test results from MongoDB. Your question banks will not be affected."
        confirmLabel="Clear History"
        variant="danger"
        onConfirm={() => {
          setConfirmClearOpen(false);
          onClearHistory();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
