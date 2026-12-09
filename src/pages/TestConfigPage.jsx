import { useState, useEffect } from 'react';
import { PlayCircle, Layers, Shuffle, CheckCircle2, AlertCircle, Loader2, Check } from 'lucide-react';

export default function TestConfigPage({
  creditStats,
  initialMode = 'individual',
  initialCollection = null,
  isStarting = false,
  startError = '',
  onBeginTest,
}) {
  const creditsList = creditStats?.credits || [];
  const nonEmptyCredits = creditsList.filter(
    (c) => (c.questionCount ?? c.count ?? 0) > 0
  );
  const firstNonEmpty = nonEmptyCredits[0]?.collectionName || creditsList[0]?.collectionName || '';

  const [mode, setMode] = useState(
    initialCollection ? 'individual' : initialMode === 'mixed' ? 'mixed' : 'individual'
  );
  const [selectedCollection, setSelectedCollection] = useState(
    initialCollection || firstNonEmpty
  );

  // Mixed test scope: 'all' or 'selected'
  const [mixedScope, setMixedScope] = useState('all');
  const [selectedMixedCollections, setSelectedMixedCollections] = useState(() =>
    nonEmptyCredits.map((c) => c.collectionName)
  );

  useEffect(() => {
    if (initialCollection) {
      setSelectedCollection(initialCollection);
      setMode('individual');
    } else if (!selectedCollection && firstNonEmpty) {
      setSelectedCollection(firstNonEmpty);
    }
  }, [initialCollection, firstNonEmpty, selectedCollection]);

  const toggleMixedCollection = (collectionName) => {
    setSelectedMixedCollections((prev) =>
      prev.includes(collectionName)
        ? prev.filter((c) => c !== collectionName)
        : [...prev, collectionName]
    );
  };

  const selectedSingleObj = creditsList.find((c) => c.collectionName === selectedCollection);
  const singleCount = selectedSingleObj?.questionCount ?? selectedSingleObj?.count ?? 0;

  const totalQuestions = creditStats?.totalQuestions ?? 0;
  const selectedMixedCount = creditsList
    .filter((c) => selectedMixedCollections.includes(c.collectionName))
    .reduce((sum, c) => sum + (c.questionCount ?? c.count ?? 0), 0);

  const activeQuestionCount =
    mode === 'individual'
      ? singleCount
      : mixedScope === 'all'
        ? totalQuestions
        : selectedMixedCount;

  const testModeSummary =
    mode === 'individual'
      ? selectedSingleObj?.displayName || selectedCollection || 'None'
      : mixedScope === 'all'
        ? 'All Question Banks Mixed'
        : `Selected Mixed (${selectedMixedCollections.length} banks)`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Configure Practice Test</h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose a single question bank or a mixed mock test across all or selected banks. Questions are shuffled on the server for each attempt.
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
          <h2 className="mt-3 text-base font-bold text-slate-900">Single Question Bank Test</h2>
          <p className="mt-1 text-sm text-slate-600">
            Practice shuffled questions from one selected subject or credit.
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
          <h2 className="mt-3 text-base font-bold text-slate-900">Mixed Practice Test</h2>
          <p className="mt-1 text-sm text-slate-600">
            Combine questions from all available banks or pick specific subjects to shuffle together.
          </p>
        </button>
      </section>

      {/* Single Bank Selector */}
      {mode === 'individual' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="text-sm font-semibold text-slate-800">Select Question Bank</h3>
          {creditsList.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No question banks available.</p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {creditsList.map((c) => {
                const count = c.questionCount ?? c.count ?? 0;
                const isSelected = selectedCollection === c.collectionName;
                return (
                  <button
                    key={c.collectionName}
                    type="button"
                    onClick={() => setSelectedCollection(c.collectionName)}
                    className={`flex min-h-[72px] flex-col justify-center rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span className="truncate text-[11px] font-semibold uppercase text-indigo-600">
                      {c.category || 'General'}
                    </span>
                    <span className="truncate text-sm font-bold text-slate-900">
                      {c.displayName}
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500">
                      {count} question{count === 1 ? '' : 's'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Mixed Mode Scope Selector (All vs Selected Credits) */}
      {mode === 'mixed' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800">Choose Credits to Include</h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMixedScope('all')}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition sm:text-sm ${
                  mixedScope === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                All Credits ({totalQuestions})
              </button>
              <button
                type="button"
                onClick={() => setMixedScope('selected')}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition sm:text-sm ${
                  mixedScope === 'selected'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Select Credits
              </button>
            </div>
          </div>

          {mixedScope === 'selected' && (
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {creditsList.map((c) => {
                const count = c.questionCount ?? c.count ?? 0;
                const checked = selectedMixedCollections.includes(c.collectionName);
                return (
                  <button
                    key={c.collectionName}
                    type="button"
                    disabled={count === 0}
                    onClick={() => toggleMixedCollection(c.collectionName)}
                    className={`flex min-h-[56px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition disabled:opacity-40 ${
                      checked
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{c.displayName}</p>
                      <p className="text-xs text-slate-500">{count} Qs</p>
                    </div>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Pre-test Confirmation Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <h3 className="text-base font-bold text-slate-900">Test Summary</h3>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3.5">
            <dt className="text-xs font-medium text-slate-500">Test Mode</dt>
            <dd className="mt-1 truncate text-sm font-bold text-slate-900">{testModeSummary}</dd>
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
              No questions are available for this selection. Choose another question bank or select at least one bank.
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
                  collectionName: mode === 'individual' ? selectedCollection : null,
                  collectionNames:
                    mode === 'mixed' && mixedScope === 'selected'
                      ? selectedMixedCollections
                      : null,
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
