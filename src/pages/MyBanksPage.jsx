import { useState, useEffect, useCallback } from 'react';
import {
  FolderKanban,
  PlusCircle,
  Globe,
  Lock,
  PlayCircle,
  Edit3,
  Trash2,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
  Sparkles,
  Save,
} from 'lucide-react';
import {
  fetchMyBanksApi,
  fetchManageBankApi,
  updateBankMetaApi,
  updateQuestionInBankApi,
  deleteQuestionInBankApi,
  deleteBankApi,
} from '../api/client.js';
import { formatDateTime } from '../utils/formatters.js';
import RichQuestionText from '../components/RichQuestionText.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

export default function MyBanksPage({
  currentUser,
  onCreateNewBank,
  onStartBankTest,
  onBanksChanged,
  onAuthExpired,
}) {
  const [stats, setStats] = useState({
    totalBanks: 0,
    totalQuestions: 0,
    publicCount: 0,
    privateCount: 0,
  });
  const [banks, setBanks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Bank Management Detail View
  const [managingBank, setManagingBank] = useState(null);
  const [manageQuestions, setManageQuestions] = useState([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Bank metadata edit state
  const [metaDraft, setMetaDraft] = useState(null);
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  // Question edit state
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [questionDraft, setQuestionDraft] = useState(null);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);

  // Delete confirmations
  const [deleteBankTarget, setDeleteBankTarget] = useState(null);
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState(null);

  const loadMyBanks = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const res = await fetchMyBanksApi();
      setStats(
        res.stats || { totalBanks: 0, totalQuestions: 0, publicCount: 0, privateCount: 0 }
      );
      setBanks(res.banks || []);
    } catch (err) {
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to load your question banks.');
    } finally {
      setIsLoading(false);
    }
  }, [onAuthExpired]);

  useEffect(() => {
    loadMyBanks();
  }, [loadMyBanks]);

  const openManageBank = async (collectionName) => {
    setIsLoadingDetail(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetchManageBankApi(collectionName);
      setManagingBank(res.bank);
      setMetaDraft({
        displayName: res.bank.displayName,
        category: res.bank.category || 'General',
        description: res.bank.description || '',
        visibility: res.bank.visibility || 'PUBLIC',
      });
      setManageQuestions(res.questions || []);
      setEditingQuestion(null);
      setQuestionDraft(null);
    } catch (err) {
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to open question bank.');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleToggleVisibilityQuick = async (bank) => {
    const nextVis = bank.visibility === 'PRIVATE' ? 'PUBLIC' : 'PRIVATE';
    setError('');
    try {
      await updateBankMetaApi(bank.collectionName, { visibility: nextVis });
      setSuccessMsg(`"${bank.displayName}" is now ${nextVis}.`);
      await loadMyBanks();
      await onBanksChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to update visibility.');
    }
  };

  const handleSaveMeta = async (e) => {
    e.preventDefault();
    if (!managingBank || !metaDraft) return;
    setIsSavingMeta(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await updateBankMetaApi(managingBank.collectionName, metaDraft);
      setManagingBank(res.bank);
      setSuccessMsg('Question bank details updated.');
      await loadMyBanks();
      await onBanksChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to update question bank.');
    } finally {
      setIsSavingMeta(false);
    }
  };

  const beginEditQuestion = (q) => {
    setEditingQuestion(q);
    setQuestionDraft({
      questionNumber: q.questionNumber,
      question: q.question || '',
      codeSnippet: q.codeSnippet || '',
      options:
        Array.isArray(q.options) && q.options.length > 0
          ? q.options.map((o) => ({ key: o.key, text: o.text }))
          : [],
      correctAnswer: q.correctAnswer || '',
      explanation: q.explanation || '',
      needsReview: Boolean(q.needsReview),
      reviewNote: q.reviewNote || '',
    });
  };

  const handleSaveQuestion = async () => {
    if (!managingBank || !editingQuestion || !questionDraft) return;
    setIsSavingQuestion(true);
    setError('');
    try {
      await updateQuestionInBankApi(
        managingBank.collectionName,
        editingQuestion.id,
        questionDraft
      );
      setEditingQuestion(null);
      setQuestionDraft(null);
      setSuccessMsg(`Updated Question #${questionDraft.questionNumber}.`);
      await openManageBank(managingBank.collectionName);
      await loadMyBanks();
      await onBanksChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to save question changes.');
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!managingBank || !deleteQuestionTarget) return;
    const q = deleteQuestionTarget;
    setDeleteQuestionTarget(null);
    try {
      await deleteQuestionInBankApi(
        managingBank.collectionName,
        q.questionNumber,
        q.id
      );
      setSuccessMsg(`Deleted Question #${q.questionNumber}.`);
      await openManageBank(managingBank.collectionName);
      await loadMyBanks();
      await onBanksChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to delete question.');
    }
  };

  const handleConfirmDeleteBank = async () => {
    if (!deleteBankTarget) return;
    const target = deleteBankTarget;
    setDeleteBankTarget(null);
    try {
      await deleteBankApi(target.collectionName);
      if (managingBank?.collectionName === target.collectionName) {
        setManagingBank(null);
      }
      setSuccessMsg(`Deleted "${target.displayName}".`);
      await loadMyBanks();
      await onBanksChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to delete question bank.');
    }
  };

  // --- MANAGE SINGLE BANK VIEW ---
  if (managingBank) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setManagingBank(null)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to My Banks</span>
          </button>

          <button
            type="button"
            disabled={(managingBank.questionCount || 0) === 0}
            onClick={() => onStartBankTest(managingBank.collectionName)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
          >
            <PlayCircle className="h-4 w-4" />
            <span>Practice This Bank</span>
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Edit Metadata */}
        {metaDraft && (
          <form
            onSubmit={handleSaveMeta}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Bank Settings
              </h2>
              <button
                type="submit"
                disabled={isSavingMeta}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 sm:text-sm"
              >
                {isSavingMeta ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Save Settings</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Name
                </label>
                <input
                  type="text"
                  value={metaDraft.displayName}
                  onChange={(e) =>
                    setMetaDraft({ ...metaDraft, displayName: e.target.value })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Subject / Category
                </label>
                <input
                  type="text"
                  value={metaDraft.category}
                  onChange={(e) =>
                    setMetaDraft({ ...metaDraft, category: e.target.value })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Visibility
                </label>
                <select
                  value={metaDraft.visibility}
                  onChange={(e) =>
                    setMetaDraft({ ...metaDraft, visibility: e.target.value })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold"
                >
                  <option value="PUBLIC">PUBLIC (All Users)</option>
                  <option value="PRIVATE">PRIVATE (Only Me)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <input
                  type="text"
                  value={metaDraft.description}
                  onChange={(e) =>
                    setMetaDraft({ ...metaDraft, description: e.target.value })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
          </form>
        )}

        {/* Questions List with Answer Keys (Owner View) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <h3 className="text-base font-bold text-slate-900 sm:text-lg">
            Questions ({manageQuestions.length})
          </h3>

          {isLoadingDetail ? (
            <div className="py-10 text-center text-sm text-slate-500">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : manageQuestions.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No questions in this bank yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {manageQuestions.map((q) => {
                const isEditing = editingQuestion?.id === q.id;
                if (isEditing && questionDraft) {
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border-2 border-indigo-400 bg-indigo-50/30 p-4 space-y-3"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-indigo-700">
                          Editing Q{q.questionNumber}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuestion(null);
                              setQuestionDraft(null);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSavingQuestion}
                            onClick={handleSaveQuestion}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            {isSavingQuestion ? 'Saving...' : 'Save Question'}
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={questionDraft.question}
                        onChange={(e) =>
                          setQuestionDraft({ ...questionDraft, question: e.target.value })
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm"
                      />
                      <textarea
                        rows={2}
                        value={questionDraft.codeSnippet}
                        onChange={(e) =>
                          setQuestionDraft({ ...questionDraft, codeSnippet: e.target.value })
                        }
                        placeholder="Optional code snippet"
                        className="w-full rounded-xl border border-slate-300 bg-slate-900 p-2.5 font-mono text-xs text-slate-100"
                      />
                      {questionDraft.options.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="edit-q-correct"
                            checked={questionDraft.correctAnswer === opt.key}
                            onChange={() =>
                              setQuestionDraft({ ...questionDraft, correctAnswer: opt.key })
                            }
                            className="h-4 w-4 accent-emerald-600"
                          />
                          <span className="w-6 text-xs font-bold">{opt.key}.</span>
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => {
                              const nextOpts = [...questionDraft.options];
                              nextOpts[idx] = { ...opt, text: e.target.value };
                              setQuestionDraft({ ...questionDraft, options: nextOpts });
                            }}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                          />
                        </div>
                      ))}
                      <input
                        type="text"
                        value={questionDraft.explanation}
                        onChange={(e) =>
                          setQuestionDraft({ ...questionDraft, explanation: e.target.value })
                        }
                        placeholder="Explanation (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  );
                }

                return (
                  <article
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-white">
                        Q{q.questionNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => beginEditQuestion(q)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteQuestionTarget(q)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 text-sm font-medium text-slate-900">
                      <RichQuestionText
                        text={q.question}
                        codeSnippet={q.codeSnippet}
                        questionImageUrl={q.questionImageUrl}
                      />
                    </div>

                    {Array.isArray(q.options) && q.options.length > 0 && (
                      <ul className="mt-2.5 space-y-1">
                        {q.options.map((opt) => (
                          <li
                            key={opt.key}
                            className={`rounded-lg border px-3 py-1.5 text-xs sm:text-sm ${
                              q.correctAnswer === opt.key
                                ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <strong>{opt.key}.</strong> {opt.text}
                          </li>
                        ))}
                      </ul>
                    )}

                    {q.explanation && (
                      <p className="mt-2 text-xs text-slate-600">
                        <strong>Explanation:</strong> {q.explanation}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <ConfirmDialog
          open={Boolean(deleteQuestionTarget)}
          title={`Delete Question #${deleteQuestionTarget?.questionNumber || ''}?`}
          message="Are you sure you want to permanently remove this question from your bank?"
          confirmLabel="Delete Question"
          variant="danger"
          onConfirm={handleConfirmDeleteQuestion}
          onCancel={() => setDeleteQuestionTarget(null)}
        />
      </div>
    );
  }

  // --- MAIN MY QUESTION BANKS DASHBOARD ---
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FolderKanban className="h-5 w-5 text-indigo-600" />
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                {currentUser?.username ? `${currentUser.username}'s Studio` : 'My Question Banks'}
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Manage your created public and private MCQ question banks, update questions, and launch practice tests.
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateNewBank}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Create Question Bank</span>
          </button>
        </div>

        {/* User Metrics Grid */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <FolderKanban className="h-4 w-4 text-indigo-600" />
              Banks Created
            </span>
            <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
              {stats.totalBanks}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <FileText className="h-4 w-4 text-indigo-600" />
              Total Questions
            </span>
            <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
              {stats.totalQuestions}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Globe className="h-4 w-4" />
              Public Banks
            </span>
            <p className="mt-1 text-xl font-bold text-emerald-900 sm:text-2xl">
              {stats.publicCount}
            </p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <Lock className="h-4 w-4" />
              Private Banks
            </span>
            <p className="mt-1 text-xl font-bold text-amber-900 sm:text-2xl">
              {stats.privateCount}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
          <p className="mt-2">Loading your question banks...</p>
        </div>
      ) : banks.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <Sparkles className="mx-auto h-10 w-10 text-indigo-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            You haven&apos;t created any question banks yet
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Upload a PDF with Grok AI or paste MongoDB questions to build your first personal or public MCQ bank.
          </p>
          <button
            type="button"
            onClick={onCreateNewBank}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Create Your First Question Bank</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {banks.map((bank) => (
            <article
              key={bank.collectionName}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                      {bank.category || 'General'}
                    </span>
                    <h2 className="truncate text-lg font-bold text-slate-900">
                      {bank.displayName}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleVisibilityQuick(bank)}
                    title="Click to toggle visibility"
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      bank.visibility === 'PRIVATE'
                        ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {bank.visibility === 'PRIVATE' ? (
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
                  </button>
                </div>

                {bank.description && (
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 sm:text-sm">
                    {bank.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>
                    <strong className="text-slate-900">{bank.questionCount}</strong> questions
                  </span>
                  <span>•</span>
                  <span>Created {formatDateTime(bank.createdAt)}</span>
                  <span>•</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                    {bank.importMethod === 'ai_pdf' ? 'AI PDF' : 'Manual'}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={bank.questionCount === 0}
                  onClick={() => onStartBankTest(bank.collectionName)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 sm:text-sm"
                >
                  <PlayCircle className="h-4 w-4" />
                  <span>Practice</span>
                </button>

                <button
                  type="button"
                  onClick={() => openManageBank(bank.collectionName)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteBankTarget(bank)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-red-200 bg-white px-3 text-red-600 hover:bg-red-50"
                  title="Delete question bank"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteBankTarget)}
        title={`Delete "${deleteBankTarget?.displayName || ''}"?`}
        message="Are you sure you want to permanently delete this question bank and all its questions?"
        confirmLabel="Delete Bank"
        variant="danger"
        onConfirm={handleConfirmDeleteBank}
        onCancel={() => setDeleteBankTarget(null)}
      />
    </div>
  );
}
