import { useState } from 'react';
import { PlayCircle, Layers, Shuffle, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { CREDITS } from '../constants/credits.js';

export default function TestConfigPage({
  creditStats,
  initialMode = 'individual',
  initialCredit = null,
  isStarting = false,
  startError = '',
  onBeginTest,
}) {
  const countsByCredit = new Map(
    (creditStats?.credits || []).map((c) => [Number(c.creditId), Number(c.count)])
  );

  const firstNonEmptyCredit =
    CREDITS.find((c) => (countsByCredit.get(c.id) ?? 0) > 0)?.id || 1;

  const [mode, setMode] = useState(
    initialCredit ? 'individual' : initialMode === 'mixed' ? 'mixed' : 'individual'
  );
  const [selectedCredit, setSelectedCredit] = useState(initialCredit || firstNonEmptyCredit);

  const totalQuestions = creditStats?.totalQuestions ?? 0;
  const creditCount = countsByCredit.get(Number(selectedCredit)) ?? 0;
  const activeQuestionCount = mode === 'individual' ? creditCount : totalQuestions;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Configure Practice Test</h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose an individual credit exam or a full mixed mock test across all four credits. Questions are shuffled on the server for each attempt.
        </p>
      </div>

      {/* Mode Selection */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode('individual')}
          className={`flex flex-col items-start rounded-2xl border p-4 text-left transition sm:p-5 ${
            mode === 'individual'
              ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Layers className="h-5 w-5" />
            </span>
            {mode === 'individual' && <CheckCircle2 className="h-5 w-5 text-indigo-600" />}
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900">Mode A: Individual Credit Test</h2>
          <p className="mt-1 text-sm text-slate-600">
            Practice shuffled questions from a single selected credit.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('mixed')}
          className={`flex flex-col items-start rounded-2xl border p-4 text-left transition sm:p-5 ${
            mode === 'mixed'
              ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Shuffle className="h-5 w-5" />
            </span>
            {mode === 'mixed' && <CheckCircle2 className="h-5 w-5 text-indigo-600" />}
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900">Mode B: All Credits Mixed Test</h2>
          <p className="mt-1 text-sm text-slate-600">
            Combines all 4 credits and shuffles every question randomly for each attempt.
          </p>
        </button>
      </section>

      {/* Credit Selector (Mode A only) */}
      {mode === 'individual' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="text-sm font-semibold text-slate-800">Select Credit</h3>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {CREDITS.map((c) => {
              const count = countsByCredit.get(c.id) ?? 0;
              const isSelected = Number(selectedCredit) === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCredit(c.id)}
                  className={`flex min-h-[68px] flex-col justify-center rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm font-bold text-slate-900">{c.label}</span>
                  <span className="mt-0.5 text-xs text-slate-500">
                    {count} question{count === 1 ? '' : 's'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Pre-test Confirmation Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <h3 className="text-base font-bold text-slate-900">Test Summary</h3>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3.5">
            <dt className="text-xs font-medium text-slate-500">Test Mode</dt>
            <dd className="mt-1 text-sm font-bold text-slate-900">
              {mode === 'individual' ? `Credit ${selectedCredit} Test` : 'All Credits Mixed'}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5">
            <dt className="text-xs font-medium text-slate-500">Number of Questions</dt>
            <dd className="mt-1 text-sm font-bold text-slate-900">{activeQuestionCount}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5">
            <dt className="text-xs font-medium text-slate-500">Total Marks</dt>
            <dd className="mt-1 text-sm font-bold text-slate-900">
              {activeQuestionCount}{' '}
              <span className="text-xs font-normal text-slate-500">(No negative marking)</span>
            </dd>
          </div>
        </dl>

        {startError && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {startError}
          </div>
        )}

        {activeQuestionCount === 0 ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>
              No questions are available in MongoDB for this selection. Choose another credit or check the Question Bank.
            </span>
          </div>
        ) : (
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              disabled={isStarting}
              onClick={() =>
                onBeginTest({
                  mode,
                  creditId: mode === 'individual' ? Number(selectedCredit) : null,
                })
              }
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-base font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:bg-indigo-400 sm:w-auto"
            >
              {isStarting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Starting Test...</span>
                </>
              ) : (
                <>
                  <PlayCircle className="h-5 w-5" />
                  <span>Confirm & Start Test</span>
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
