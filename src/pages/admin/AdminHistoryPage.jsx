import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  History,
  Eye,
  Loader2,
  User,
  Calendar,
  Filter,
  ArrowLeft,
  Trash2,
} from 'lucide-react';
import {
  adminFetchTestHistoryApi,
  adminFetchTestHistoryDetailApi,
  adminDeleteHistoryAttemptApi,
  adminClearAllHistoryApi,
} from '../../api/client.js';
import { formatDateTime } from '../../utils/formatters.js';
import RichQuestionText from '../../components/RichQuestionText.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';

export default function AdminHistoryPage({
  creditsList = [],
  onAdminAuthExpired,
}) {
  const [userNameFilter, setUserNameFilter] = useState('');
  const [creditFilter, setCreditFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [history, setHistory] = useState([]);
  const [totalAll, setTotalAll] = useState(0);
  const [distinctUsers, setDistinctUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleteAttemptTarget, setDeleteAttemptTarget] = useState(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await adminFetchTestHistoryApi({
        userName: userNameFilter.trim(),
        credit: creditFilter,
        dateFrom,
        dateTo,
      });
      setHistory(data.history || []);
      setTotalAll(data.totalAll ?? data.total ?? 0);
      setDistinctUsers(data.distinctUsers || []);
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }
      setError(err?.message || 'Failed to load test history.');
    } finally {
      setIsLoading(false);
    }
  }, [userNameFilter, creditFilter, dateFrom, dateTo, onAdminAuthExpired]);

  useEffect(() => {
    const timer = setTimeout(loadHistory, userNameFilter ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadHistory, userNameFilter]);

  const handleOpenDetail = async (attemptId) => {
    setLoadingDetail(true);
    setError('');
    try {
      const detail = await adminFetchTestHistoryDetailApi(attemptId);
      setSelectedDetail(detail);
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }
      setError(err?.message || 'Failed to load attempt details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDeleteAttempt = async () => {
    if (!deleteAttemptTarget) return;
    const id = deleteAttemptTarget.id;
    setDeleteAttemptTarget(null);
    try {
      await adminDeleteHistoryAttemptApi(id);
      await loadHistory();
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to delete history attempt.');
    }
  };

  const handleClearAllHistory = async () => {
    setConfirmClearAllOpen(false);
    try {
      await adminClearAllHistoryApi();
      await loadHistory();
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to clear history.');
    }
  };

  if (selectedDetail) {
    const { attempt, evaluation } = selectedDetail;
    const items = evaluation?.evaluatedItems || [];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to All Users History</span>
            </button>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              {attempt.userName} — {attempt.modeLabel}
            </h2>
            <p className="text-xs text-slate-500">
              {formatDateTime(attempt.createdAt)} • Marks: {attempt.marks}/{attempt.maxMarks} (
              {attempt.percentage}%)
            </p>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No detailed question snapshot available for this attempt.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item, idx) => (
              <article
                key={`${item.question.id}_${idx}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Q{idx + 1} ({item.question.creditName || item.question.collectionName})
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      item.status === 'correct'
                        ? 'bg-emerald-50 text-emerald-700'
                        : item.status === 'wrong'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {item.status === 'correct'
                      ? 'Correct'
                      : item.status === 'wrong'
                        ? `Wrong (Selected: ${item.selectedOption}, Correct: ${item.correctAnswer})`
                        : 'Unanswered'}
                  </span>
                </div>
                <RichQuestionText
                  text={item.question.question}
                  codeSnippet={item.question.codeSnippet}
                  images={item.question.images}
                  questionImageUrl={item.question.questionImageUrl}
                  compact
                />
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">All Users Test History</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              Showing {history.length} of {totalAll} attempts
            </span>
            {totalAll > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAllOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All History</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="admin-hist-user" className="mb-1 block text-xs font-medium text-slate-600">
              Filter by User Name
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="admin-hist-user"
                type="search"
                list="admin-distinct-users"
                value={userNameFilter}
                onChange={(e) => setUserNameFilter(e.target.value)}
                placeholder="Search user name..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <datalist id="admin-distinct-users">
                {distinctUsers.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="admin-hist-credit" className="mb-1 block text-xs font-medium text-slate-600">
              Filter by Credit
            </label>
            <select
              id="admin-hist-credit"
              value={creditFilter}
              onChange={(e) => setCreditFilter(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Credits / Modes</option>
              {creditsList.map((c) => (
                <option key={c.collectionName} value={c.collectionName}>
                  {c.displayName} ({c.collectionName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="admin-hist-from" className="mb-1 block text-xs font-medium text-slate-600">
              From Date
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="admin-hist-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-hist-to" className="mb-1 block text-xs font-medium text-slate-600">
              To Date
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="admin-hist-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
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
          <span>Loading all users&apos; history...</span>
        </div>
      ) : history.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs">
          <History className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          No test history records match these filters.
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((attempt) => (
            <article
              key={attempt.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                    <User className="h-3.5 w-3.5 text-indigo-600" />
                    {attempt.userName || 'Legacy / Unknown User'}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                    {attempt.modeLabel}
                  </h3>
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
                  {attempt.userCleared && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      Cleared by user
                    </span>
                  )}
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
                    disabled={loadingDetail}
                    onClick={() => handleOpenDetail(attempt.id)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
                  >
                    <Eye className="h-4 w-4" />
                    <span>Inspect</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteAttemptTarget(attempt)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
                  title="Permanently delete this test attempt"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteAttemptTarget)}
        title="Permanently Delete Attempt?"
        message={`Remove ${deleteAttemptTarget?.userName || 'this user'}'s attempt on "${deleteAttemptTarget?.modeLabel || ''}" from MongoDB permanently?`}
        confirmLabel="Delete Permanently"
        variant="danger"
        onConfirm={handleDeleteAttempt}
        onCancel={() => setDeleteAttemptTarget(null)}
      />

      <ConfirmDialog
        open={confirmClearAllOpen}
        title="Clear All Users' Test History?"
        message="This will permanently delete ALL stored test history records across all users in MongoDB. This cannot be undone."
        confirmLabel="Clear All Permanently"
        variant="danger"
        onConfirm={handleClearAllHistory}
        onCancel={() => setConfirmClearAllOpen(false)}
      />
    </div>
  );
}
