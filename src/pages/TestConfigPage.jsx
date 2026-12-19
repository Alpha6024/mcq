import { useState, useEffect, useMemo } from 'react';
import {
  PlayCircle,
  Layers,
  Shuffle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Check,
  Search,
  Flame,
  User,
  Globe,
  Lock,
} from 'lucide-react';

export default function TestConfigPage({
  creditStats,
  initialMode = 'individual',
  initialCollection = null,
  isStarting = false,
  startError = '',
  onBeginTest,
}) {
  const creditsList = creditStats?.credits || [];

  // Search, Owner Scope ('all' | 'mine'), and Sort ('default' | 'trending' | 'questions')
  const [searchQuery, setSearchQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('all'); // 'all' | 'mine'
  const [sortBy, setSortBy] = useState('trending'); // 'trending' | 'default' | 'questions'

  const filteredCredits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = creditsList.filter((c) => {
      if (ownerFilter === 'mine' && !c.isOwner) return false;
      if (q) {
        const hay = `${c.displayName || ''} ${c.category || ''} ${c.ownerUsername || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'trending') {
      return [...list].sort(
        (a, b) =>
          (b.attemptCount ?? 0) - (a.attemptCount ?? 0) ||
          (b.questionCount ?? 0) - (a.questionCount ?? 0)
      );
    }
    if (sortBy === 'questions') {
      return [...list].sort(
        (a, b) => (b.questionCount ?? 0) - (a.questionCount ?? 0)
      );
    }
    return list;
  }, [creditsList, searchQuery, ownerFilter, sortBy]);

  const nonEmptyCredits = creditsList.filter(
    (c) => (c.questionCount ?? c.count ?? 0) > 0
  );
  const firstNonEmpty =
    filteredCredits.find((c) => (c.questionCount ?? c.count ?? 0) > 0)?.collectionName ||
    nonEmptyCredits[0]?.collectionName ||
    creditsList[0]?.collectionName ||
    '';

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

  const filteredNonEmptyNames = filteredCredits
    .filter((c) => (c.questionCount ?? c.count ?? 0) > 0)
    .map((c) => c.collectionName);

  const filteredTotalQuestions = filteredCredits.reduce(
    (sum, c) => sum + (c.questionCount ?? c.count ?? 0),
    0
  );
  const selectedMixedCount = creditsList
    .filter((c) => selectedMixedCollections.includes(c.collectionName))
    .reduce((sum, c) => sum + (c.questionCount ?? c.count ?? 0), 0);

  const activeQuestionCount =
    mode === 'individual'
      ? singleCount
      : mixedScope === 'all'
        ? filteredTotalQuestions
        : selectedMixedCount;

  const testModeSummary =
    mode === 'individual'
      ? selectedSingleObj?.displayName || selectedCollection || 'None'
      : mixedScope === 'all'
        ? ownerFilter === 'mine'
          ? 'My Banks Mixed Test'
          : 'All Filtered Banks Mixed'
        : `Selected Mixed (${selectedMixedCollections.length} banks)`;

  const handleStartSubmit = () => {
    if (mode === 'individual') {
      onBeginTest({
        mode: 'individual',
        collectionName: selectedCollection,
      });
      return;
    }

    if (mixedScope === 'selected') {
      onBeginTest({
        mode: 'mixed',
        collectionNames: selectedMixedCollections,
      });
      return;
    }

    // If 'all' scope has search or owner filter active, pass the filtered list; else null (all visible)
    const isFilteredSubset = ownerFilter === 'mine' || searchQuery.trim().length > 0;
    onBeginTest({
      mode: 'mixed',
      collectionNames: isFilteredSubset ? filteredNonEmptyNames : null,
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Start Practice Test</h1>
        <p className="mt-1 text-sm text-slate-500">
          Search banks, browse most trending tests, or filter to your own question banks.
        </p>
      </div>

      {/* Mode Selection */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode('individual')}
          className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition sm:p-5 ${
            mode === 'individual'
              ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <Layers className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Single Bank Test</h2>
              {mode === 'individual' && <CheckCircle2 className="h-5 w-5 text-indigo-600" />}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
              Practice shuffled questions from one chosen bank.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('mixed')}
          className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition sm:p-5 ${
            mode === 'mixed'
              ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <Shuffle className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Mixed Test</h2>
              {mode === 'mixed' && <CheckCircle2 className="h-5 w-5 text-indigo-600" />}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
              Shuffle questions across all or multiple selected banks.
            </p>
          </div>
        </button>
      </section>

      {/* Search, Owner Filter & Trending Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search question banks by name, subject, or creator..."
              className="min-h-[42px] w-full rounded-xl border border-slate-300 pr-3.5 pl-10 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Filter: All vs My Banks */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setOwnerFilter('all')}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  ownerFilter === 'all'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Banks
              </button>
              <button
                type="button"
                onClick={() => setOwnerFilter('mine')}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-semibold transition ${
                  ownerFilter === 'mine'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                <span>Only My Banks</span>
              </button>
            </div>

            {/* Sort Toggle: Most Trending / Most Questions / Default */}
            <button
              type="button"
              onClick={() =>
                setSortBy((prev) =>
                  prev === 'trending' ? 'questions' : prev === 'questions' ? 'default' : 'trending'
                )
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                sortBy === 'trending'
                  ? 'border-orange-300 bg-orange-50 text-orange-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Click to cycle sort order"
            >
              <Flame className="h-3.5 w-3.5" />
              <span>
                {sortBy === 'trending'
                  ? 'Most Trending'
                  : sortBy === 'questions'
                    ? 'Most Questions'
                    : 'Default Order'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Single Bank Selector */}
      {mode === 'individual' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Select Question Bank ({filteredCredits.length})
            </h3>
            {sortBy === 'trending' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-600">
                <Flame className="h-3.5 w-3.5" />
                Sorted by popularity
              </span>
            )}
          </div>

          {filteredCredits.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No question banks match your search/filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCredits.map((c) => {
                const count = c.questionCount ?? c.count ?? 0;
                const attempts = c.attemptCount ?? 0;
                const isSelected = selectedCollection === c.collectionName;

                return (
                  <button
                    key={c.collectionName}
                    type="button"
                    onClick={() => setSelectedCollection(c.collectionName)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold uppercase text-indigo-600">
                        {c.category || 'General'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        {c.visibility === 'PRIVATE' ? (
                          <Lock className="h-3 w-3 text-amber-600" />
                        ) : (
                          <Globe className="h-3 w-3 text-slate-400" />
                        )}
                      </span>
                    </div>

                    <span className="mt-1 truncate text-sm font-bold text-slate-900">
                      {c.displayName}
                    </span>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                      <span>
                        <strong className="text-slate-800">{count}</strong> Qs
                      </span>
                      {attempts > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-orange-600">
                          <Flame className="h-3 w-3" />
                          {attempts} {attempts === 1 ? 'attempt' : 'attempts'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Mixed Mode Scope Selector (All Filtered vs Selected Banks) */}
      {mode === 'mixed' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800">
              Choose Question Banks to Mix
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMixedScope('all')}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition sm:text-sm ${
                  mixedScope === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                All Shown ({filteredTotalQuestions} Qs)
              </button>
              <button
                type="button"
                onClick={() => setMixedScope('selected')}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition sm:text-sm ${
                  mixedScope === 'selected'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Pick Specific Banks
              </button>
            </div>
          </div>

          {mixedScope === 'selected' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCredits.map((c) => {
                const count = c.questionCount ?? c.count ?? 0;
                const attempts = c.attemptCount ?? 0;
                const checked = selectedMixedCollections.includes(c.collectionName);
                return (
                  <button
                    key={c.collectionName}
                    type="button"
                    disabled={count === 0}
                    onClick={() => toggleMixedCollection(c.collectionName)}
                    className={`flex min-h-[60px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition disabled:opacity-40 ${
                      checked
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{c.displayName}</p>
                      <p className="text-xs text-slate-500">
                        {count} Qs{attempts > 0 ? ` • ${attempts} tests` : ''}
                      </p>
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-3 gap-4 sm:gap-8">
            <div>
              <span className="text-xs font-medium text-slate-500">Mode</span>
              <p className="mt-0.5 max-w-[160px] truncate text-sm font-bold text-slate-900">
                {testModeSummary}
              </p>
            </div>
            <div>
              <span className="text-xs font-medium text-slate-500">Questions</span>
              <p className="mt-0.5 text-sm font-bold text-slate-900">{activeQuestionCount}</p>
            </div>
            <div>
              <span className="text-xs font-medium text-slate-500">Total Marks</span>
              <p className="mt-0.5 text-sm font-bold text-slate-900">{activeQuestionCount}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isStarting || activeQuestionCount === 0}
            onClick={handleStartSubmit}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:text-base"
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

        {startError && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {startError}
          </div>
        )}

        {activeQuestionCount === 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 sm:text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              No questions are available for this selection. Pick another bank or switch filter to All Banks.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
