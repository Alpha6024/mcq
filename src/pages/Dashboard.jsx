import {
  PlayCircle,
  Database,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Award,
  ArrowRight,
  RefreshCw,
  Globe,
  Lock,
  PlusCircle,
  FolderKanban,
} from 'lucide-react';
import { formatDateTime } from '../utils/formatters.js';

export default function Dashboard({
  creditStats,
  testHistory,
  isRefreshing,
  onRefresh,
  onStartTest,
  onManageBank,
  onCreateBank,
  onOpenMyBanks,
  onViewHistory,
  onViewAttemptDetail,
}) {
  const totalQuestions = creditStats?.totalQuestions ?? 0;
  const creditsAvailable = creditStats?.creditsAvailable ?? 0;
  const totalCredits = creditStats?.totalCredits ?? 0;
  const avgPerCredit = creditStats?.averagePerCredit ?? 0;
  const creditsList = creditStats?.credits || [];

  const recentAttempts = (testHistory || []).slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Hero / Primary Actions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              MCQ Preparation
            </h1>
            <p className="mt-1 text-sm text-slate-600 sm:text-base">
              Practice across any subject or question bank with server-evaluated tests and persistent attempt history.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={() => onStartTest(null)}
              disabled={totalQuestions === 0}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <PlayCircle className="h-4 w-4 shrink-0" />
              <span>Start Test</span>
            </button>

            <button
              type="button"
              onClick={() => onManageBank(null)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Database className="h-4 w-4 shrink-0" />
              <span>Question Bank</span>
            </button>

            {onCreateBank && (
              <button
                type="button"
                onClick={onCreateBank}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                <span>Create Bank</span>
              </button>
            )}

            {onOpenMyBanks && (
              <button
                type="button"
                onClick={onOpenMyBanks}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <FolderKanban className="h-4 w-4 shrink-0" />
                <span>My Banks</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh statistics"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="sm:hidden lg:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
              <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
              <span className="truncate">Total Questions</span>
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{totalQuestions}</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
              <Layers className="h-4 w-4 shrink-0 text-indigo-600" />
              <span className="truncate">Question Banks</span>
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
              {creditsAvailable}{' '}
              <span className="text-sm font-normal text-slate-500">/ {totalCredits}</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 sm:p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
              <Award className="h-4 w-4 shrink-0 text-indigo-600" />
              <span className="truncate">Avg / Bank</span>
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{avgPerCredit}</p>
          </div>
        </div>
      </section>

      {/* Dynamic Question Bank Cards */}
      <section aria-labelledby="credits-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="credits-heading" className="text-base font-semibold text-slate-900 sm:text-lg">
            Available Question Banks
          </h2>
          <span className="text-xs text-slate-500 sm:text-sm">
            {totalCredits} {totalCredits === 1 ? 'Bank' : 'Banks'}
          </span>
        </div>

        {creditsList.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-xs">
            No question banks are available yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 min-[350px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {creditsList.map((credit) => {
              const count = credit.questionCount ?? credit.count ?? 0;
              const hasQuestions = count > 0;

              return (
                <div
                  key={credit.collectionName}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-slate-300 sm:p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          {credit.category || 'General'}
                        </span>
                        <h3 className="truncate text-base font-bold text-slate-900 sm:text-lg">
                          {credit.displayName}
                        </h3>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold sm:text-xs ${
                          hasQuestions
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {hasQuestions ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Ready</span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3 w-3" />
                            <span>Empty</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          credit.visibility === 'PRIVATE'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {credit.visibility === 'PRIVATE' ? (
                          <>
                            <Lock className="h-3 w-3" />
                            <span>Private</span>
                          </>
                        ) : (
                          <>
                            <Globe className="h-3 w-3" />
                            <span>Public</span>
                          </>
                        )}
                      </span>
                      {credit.ownerUsername && (
                        <span className="truncate text-[11px] text-slate-500">
                          by @{credit.ownerUsername}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5">
                      <p className="text-2xl font-bold text-slate-900">{count}</p>
                      <p className="text-xs text-slate-500 sm:text-sm">
                        {hasQuestions
                          ? count === 1
                            ? 'Question'
                            : 'Questions'
                          : 'No questions available'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={!hasQuestions}
                      onClick={() => onStartTest(credit.collectionName)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 sm:text-sm"
                    >
                      <PlayCircle className="h-4 w-4 shrink-0" />
                      <span>Start Test</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onManageBank(credit.collectionName)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
                    >
                      <Database className="h-4 w-4 shrink-0" />
                      <span>View Questions</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Test Attempts Preview */}
      {recentAttempts.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
              Recent Test Attempts
            </h2>
            <button
              type="button"
              onClick={onViewHistory}
              className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              <span>View all</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {recentAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{attempt.modeLabel}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(attempt.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-slate-900">
                    {attempt.marks}/{attempt.maxMarks}
                  </span>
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
                  {attempt.hasSnapshot && onViewAttemptDetail && (
                    <button
                      type="button"
                      onClick={() => onViewAttemptDetail(attempt.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Details
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
