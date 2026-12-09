import { useState } from 'react';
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
} from 'lucide-react';
import { formatDateTime } from '../../utils/formatters.js';
import { adminDeleteCreditApi } from '../../api/client.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import AdminImportPage from './AdminImportPage.jsx';
import AdminQuestionBankPage from './AdminQuestionBankPage.jsx';
import AdminPromptGeneratorPage from './AdminPromptGeneratorPage.jsx';
import AdminHistoryPage from './AdminHistoryPage.jsx';

const ADMIN_TABS = [
  { id: 'credits', label: 'Credit Management', icon: Layers },
  { id: 'prompt', label: 'Generate PDF Import Prompt', icon: Sparkles },
  { id: 'import', label: 'Add Credit / Import', icon: PlusCircle },
  { id: 'bank', label: 'Question Bank', icon: Database },
  { id: 'history', label: 'Test History', icon: History },
];

export default function AdminDashboardPage({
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

  const creditsList = creditStats?.credits || [];
  const totalCredits = creditStats?.totalCredits ?? creditsList.length;
  const totalQuestions = creditStats?.totalQuestions ?? 0;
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

          {/* Credit Management List */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Credit Management</h2>
                <p className="text-xs text-slate-500 sm:text-sm">
                  Each question bank has its own MongoDB collection inside the <code>mcq</code> database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                <span>Add Credit / Import</span>
              </button>
            </div>

            {creditsList.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No credits found. Click <strong>Add Credit / Import</strong> to create your first question bank.
              </div>
            ) : (
              <div className="space-y-3">
                {creditsList.map((credit) => (
                  <article
                    key={credit.collectionName}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {credit.displayName}
                        </h3>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {credit.category || 'General'}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 font-mono text-xs text-slate-700">
                          {credit.collectionName}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 sm:text-sm">
                        <strong>{credit.questionCount ?? credit.count ?? 0}</strong> questions •
                        Created: {formatDateTime(credit.createdAt)}
                        {credit.lastImportedAt
                          ? ` • Last import: ${formatDateTime(credit.lastImportedAt)}`
                          : ''}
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
                        <span>Manage Questions</span>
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

      {activeTab === 'prompt' && <AdminPromptGeneratorPage />}

      {activeTab === 'import' && (
        <AdminImportPage
          creditsList={creditsList}
          onImportSuccess={async (colName) => {
            await onRefreshStats();
            setSelectedBankCollection(colName);
          }}
          onAdminAuthExpired={onAdminAuthExpired}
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
