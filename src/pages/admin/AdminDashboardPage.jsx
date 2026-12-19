import { useState, useEffect, useCallback } from 'react';
import {
  Layers,
  PlusCircle,
  Database,
  Trash2,
  FileText,
  Clock,
  LogOut,
  Plus,
  Sparkles,
  History,
  Users,
  Search,
  Globe,
  Lock,
  Megaphone,
} from 'lucide-react';
import { formatDateTime } from '../../utils/formatters.js';
import {
  adminDeleteCreditApi,
  adminFetchAllBanksApi,
} from '../../api/client.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import CreateQuestionBankPage from '../CreateQuestionBankPage.jsx';
import AdminQuestionBankPage from './AdminQuestionBankPage.jsx';
import AdminAnnouncementsPage from './AdminAnnouncementsPage.jsx';
import AdminHistoryPage from './AdminHistoryPage.jsx';
import AdminUsersPage from './AdminUsersPage.jsx';

const ADMIN_TABS = [
  { id: 'credits', label: 'All Question Banks', icon: Layers },
  { id: 'users', label: 'Users & Admin Access', icon: Users },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'import', label: 'Create Bank (AI)', icon: PlusCircle },
  { id: 'bank', label: 'Inspect Questions', icon: Database },
  { id: 'history', label: 'Test History', icon: History },
];

export default function AdminDashboardPage({
  currentUser = null,
  creditStats,
  onRefreshStats,
  onAdminAuthExpired,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState('credits');
  const [selectedBankCollection, setSelectedBankCollection] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Platform-wide Question Bank filters (includes PRIVATE banks across all owners)
  const [allBanks, setAllBanks] = useState([]);
  const [bankSearch, setBankSearch] = useState('');
  const [bankOwnerFilter, setBankOwnerFilter] = useState('');
  const [bankVisibilityFilter, setBankVisibilityFilter] = useState('ALL');
  const [isLoadingBanks, setIsLoadingBanks] = useState(false);

  const loadAllPlatformBanks = useCallback(async () => {
    setIsLoadingBanks(true);
    try {
      const res = await adminFetchAllBanksApi({
        q: bankSearch.trim(),
        owner: bankOwnerFilter.trim(),
        visibility: bankVisibilityFilter,
      });
      setAllBanks(res.banks || []);
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        onAdminAuthExpired?.();
        return;
      }
      setActionError(err?.message || 'Failed to load platform question banks.');
    } finally {
      setIsLoadingBanks(false);
    }
  }, [bankSearch, bankOwnerFilter, bankVisibilityFilter, onAdminAuthExpired]);

  useEffect(() => {
    if (activeTab === 'credits') {
      const timer = setTimeout(loadAllPlatformBanks, bankSearch || bankOwnerFilter ? 200 : 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [activeTab, loadAllPlatformBanks, bankSearch, bankOwnerFilter]);

  const creditsList = allBanks.length > 0 ? allBanks : creditStats?.credits || [];
  const totalCredits = allBanks.length || (creditStats?.totalCredits ?? creditsList.length);
  const totalQuestions =
    allBanks.length > 0
      ? allBanks.reduce((sum, b) => sum + (b.questionCount ?? 0), 0)
      : creditStats?.totalQuestions ?? 0;
  const latestImportAt = creditStats?.latestImportAt;

  const handleConfirmDeleteCredit = async () => {
    if (!deleteTarget) return;
    const colName = deleteTarget.collectionName;
    setDeleteTarget(null);
    setIsDeleting(true);
    setActionError('');
    setActionSuccess('');
    try {
      await adminDeleteCreditApi(colName);
      setActionSuccess(
        `Deleted "${deleteTarget.displayName}" (${colName}) and all its questions.`
      );
      if (selectedBankCollection === colName) {
        setSelectedBankCollection('');
      }
      await onRefreshStats();
      await loadAllPlatformBanks();
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }
      setActionError(err?.message || 'Failed to delete credit.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Mobile-First Admin Section Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:p-3">
        <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActionError('');
                  setActionSuccess('');
                  setActiveTab(tab.id);
                }}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition sm:px-4 sm:text-sm ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="hidden min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 text-sm font-semibold text-red-700 hover:bg-red-100 sm:inline-flex"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>

      {/* Overview Metrics */}
      {activeTab === 'credits' && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
                <Layers className="h-4 w-4 text-indigo-600" />
                Total Credits
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900">{totalCredits}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
                <FileText className="h-4 w-4 text-indigo-600" />
                Total Questions
              </span>
              <p className="mt-1 text-2xl font-bold text-slate-900">{totalQuestions}</p>
            </div>
            <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
                <Clock className="h-4 w-4 text-indigo-600" />
                Latest Import
              </span>
              <p className="mt-1 text-sm font-bold text-slate-900 sm:text-base">
                {latestImportAt ? formatDateTime(latestImportAt) : '—'}
              </p>
            </div>
          </section>

          {actionError && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {actionError}
            </div>
          )}

          {actionSuccess && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              {actionSuccess}
            </div>
          )}

          {/* All Platform Question Banks List (Public + Private, Search & Filter) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Platform Question Bank Management
                </h2>
                <p className="text-xs text-slate-500 sm:text-sm">
                  View and manage all public and private question banks created by any user.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                <span>Create / Import Bank</span>
              </button>
            </div>

            {/* Search & Filters */}
            <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Search bank name or subject..."
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 pr-3 pl-9 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={bankOwnerFilter}
                onChange={(e) => setBankOwnerFilter(e.target.value)}
                placeholder="Filter by owner username..."
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <select
                value={bankVisibilityFilter}
                onChange={(e) => setBankVisibilityFilter(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Visibilities (Public & Private)</option>
                <option value="PUBLIC">Public Only</option>
                <option value="PRIVATE">Private Only</option>
              </select>
            </div>

            {isLoadingBanks ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Loading platform question banks...
              </div>
            ) : allBanks.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No matching question banks found.
              </div>
            ) : (
              <div className="space-y-3">
                {allBanks.map((credit) => (
                  <article
                    key={credit.collectionName}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {credit.displayName}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            credit.visibility === 'PRIVATE'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {credit.visibility === 'PRIVATE' ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <Globe className="h-3 w-3" />
                          )}
                          {credit.visibility || 'PUBLIC'}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {credit.category || 'General'}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          Owner: @{credit.ownerUsername || 'Platform Admin'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 sm:text-sm">
                        <strong>{credit.questionCount ?? credit.count ?? 0}</strong> questions •
                        Created: {formatDateTime(credit.createdAt)} •{' '}
                        <code className="text-xs text-slate-500">{credit.collectionName}</code>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBankCollection(credit.collectionName);
                          setActiveTab('bank');
                        }}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:flex-initial sm:text-sm"
                      >
                        <Database className="h-4 w-4" />
                        <span>View Questions</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setDeleteTarget(credit)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 sm:text-sm"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {activeTab === 'users' && (
        <AdminUsersPage
          currentUserId={currentUser?.userId || ''}
          onUsersChanged={async () => {
            await onRefreshStats();
            await loadAllPlatformBanks();
          }}
          onAdminAuthExpired={onAdminAuthExpired}
        />
      )}

      {activeTab === 'announcements' && (
        <AdminAnnouncementsPage
          onAnnouncementsChanged={onRefreshStats}
          onAdminAuthExpired={onAdminAuthExpired}
        />
      )}

      {activeTab === 'import' && (
        <CreateQuestionBankPage
          ownedBanks={creditsList}
          onCreatedSuccess={async (bank) => {
            await onRefreshStats();
            if (bank?.collectionName) {
              setSelectedBankCollection(bank.collectionName);
            }
          }}
          onAuthExpired={onAdminAuthExpired}
        />
      )}

      {activeTab === 'bank' && (
        <AdminQuestionBankPage
          creditsList={creditsList}
          initialCollection={selectedBankCollection}
          onQuestionsChanged={onRefreshStats}
          onAdminAuthExpired={onAdminAuthExpired}
        />
      )}

      {activeTab === 'history' && (
        <AdminHistoryPage
          creditsList={creditsList}
          onAdminAuthExpired={onAdminAuthExpired}
        />
      )}

      {/* Exact Required Delete Credit Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.displayName || ''}"?`}
        message="Are you sure you want to permanently delete this credit and all its questions?"
        confirmLabel="Delete Credit"
        variant="danger"
        onConfirm={handleConfirmDeleteCredit}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
