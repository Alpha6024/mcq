import {
  PlayCircle,
  Database,
  ArrowRight,
  RefreshCw,
  Globe,
  Lock,
  PlusCircle,
  Flame,
} from 'lucide-react';
import { formatDateTime } from '../utils/formatters.js';
import AnnouncementBanner from '../components/AnnouncementBanner.jsx';

export default function Dashboard({
  announcements = [],
  creditStats,
  testHistory,
  isRefreshing,
  onRefresh,
  onStartTest,
  onManageBank,
  onCreateBank,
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
    <div className="space-y-8">
      {/* Admin Cloud Announcement Banners (ImgBB) */}
      <AnnouncementBanner announcements={announcements} />

      {/* Clean Hero Header */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              MCQ Preparation
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 sm:text-base">
              Practice curated and AI-generated question banks with instant scoring and progress tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onStartTest(null)}
              disabled={totalQuestions === 0}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <PlayCircle className="h-4 w-4 shrink-0" />
              <span>Start Test</span>
            </button>

            {onCreateBank && (
              <button
                type="button"
                onClick={onCreateBank}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                <span>Create Bank</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onManageBank(null)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Database className="h-4 w-4 shrink-0" />
              <span>Browse Questions</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh statistics"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Clean Summary Metrics Bar */}
        <div className="mt-6 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-100 bg-slate-50/70 py-3 sm:py-4">
          <div className="px-3 text-center sm:px-6 sm:text-left">
            <span className="text-xs font-medium text-slate-500">Total Questions</span>
            <p className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl">{totalQuestions}</p>
          </div>
          <div className="px-3 text-center sm:px-6 sm:text-left">
            <span className="text-xs font-medium text-slate-500">Active Banks</span>
            <p className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl">
              {creditsAvailable}
              <span className="text-sm font-normal text-slate-400"> / {totalCredits}</span>
            </p>
          </div>
          <div className="px-3 text-center sm:px-6 sm:text-left">
            <span className="text-xs font-medium text-slate-500">Avg / Bank</span>
            <p className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl">{avgPerCredit}</p>
          </div>
        </div>
      </section>

      {/* Spacious Question Bank Cards (3 columns max on desktop) */}
      <section aria-labelledby="credits-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="credits-heading" className="text-lg font-bold text-slate-900">
            Question Banks
          </h2>
          <span className="text-xs font-medium text-slate-500 sm:text-sm">
            {totalCredits} {totalCredits === 1 ? 'bank' : 'banks'} available
          </span>
        </div>

        {creditsList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No question banks available yet. Click <strong>Create Bank</strong> to add one.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {creditsList.map((credit) => {
              const count = credit.questionCount ?? credit.count ?? 0;
              const attempts = credit.attemptCount ?? 0;
              const hasQuestions = count > 0;

              return (
                <article
                  key={credit.collectionName}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold uppercase tracking-wider text-indigo-600">
                        {credit.category || 'General'}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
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
                    </div>

                    <h3 className="mt-2 truncate text-lg font-bold text-slate-900">
                      {credit.displayName}
                    </h3>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {count} {count === 1 ? 'Question' : 'Questions'}
                      </span>
                      {credit.ownerUsername && <span>by @{credit.ownerUsername}</span>}
                      {attempts > 0 && (
                        <span className="inline-flex items-center gap-1 font-medium text-orange-600">
                          <Flame className="h-3.5 w-3.5" />
                          {attempts} {attempts === 1 ? 'test' : 'tests'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!hasQuestions}
                      onClick={() => onStartTest(credit.collectionName)}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      <PlayCircle className="h-4 w-4 shrink-0" />
                      <span>Start Test</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onManageBank(credit.collectionName)}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      Questions
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Clean Recent Attempts */}
      {recentAttempts.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={onViewHistory}
              className="inline-flex min-h-[36px] items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              <span>All history</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {recentAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-slate-900">{attempt.modeLabel}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(attempt.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-slate-800">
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
                      Review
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
