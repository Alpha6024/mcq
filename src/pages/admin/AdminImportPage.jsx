import { useState, useMemo } from 'react';
import {
  Copy,
  Check,
  Upload,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  adminCreateCreditApi,
  adminImportQuestionsApi,
} from '../../api/client.js';
import {
  parseSafeImportText,
  slugifyCollectionName,
  validateCollectionNameInput,
} from '../../utils/safeImportParser.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';

const SAMPLE_STRUCTURE = `use("mcq");

db.createCollection("java_programming");

db.java_programming.insertMany([
  {
    questionNumber: 1,
    question: "What is Java?",
    options: [
      { key: "A", text: "Programming language" },
      { key: "B", text: "Database" },
      { key: "C", text: "Operating system" },
      { key: "D", text: "Browser" }
    ],
    correctAnswer: "A",
    explanation: "Java is a high-level programming language."
  }
]);`;

const FIELD_DOCS = [
  { field: 'questionNumber', purpose: 'Question number' },
  { field: 'question', purpose: 'Actual question' },
  { field: 'options', purpose: 'Available choices' },
  { field: 'correctAnswer', purpose: 'Correct option key' },
  { field: 'explanation', purpose: 'Short explanation' },
  { field: 'codeSnippet', purpose: 'Optional programming code' },
  { field: 'questionImageUrl', purpose: 'Optional question image' },
  { field: 'acceptedAnswers', purpose: 'Optional multiple correct answers' },
  { field: 'answerText', purpose: 'Answer for questions without options' },
];

export default function AdminImportPage({
  creditsList = [],
  onImportSuccess,
  onAdminAuthExpired,
}) {
  const [targetMode, setTargetMode] = useState('new'); // 'new' | 'existing'
  const [existingCollection, setExistingCollection] = useState(
    creditsList[0]?.collectionName || ''
  );

  // New credit form fields
  const [displayName, setDisplayName] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [collectionEditedManually, setCollectionEditedManually] = useState(false);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');

  // Reference panel state
  const [copied, setCopied] = useState(false);
  const [showFieldTable, setShowFieldTable] = useState(true);

  // Import query editor & status
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState(null);
  const [confirmAppendState, setConfirmAppendState] = useState({
    open: false,
    existingCount: 0,
    questions: [],
    collection: '',
  });

  const handleDisplayNameChange = (val) => {
    setDisplayName(val);
    if (!collectionEditedManually) {
      setCollectionName(slugifyCollectionName(val));
    }
  };

  const collectionValidationError = useMemo(() => {
    if (targetMode !== 'new') return '';
    if (!collectionName) return '';
    return validateCollectionNameInput(collectionName);
  }, [targetMode, collectionName]);

  const parsedPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return parseSafeImportText(importText);
  }, [importText]);

  const handleCopyStructure = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_STRUCTURE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback selection copy for older mobile browsers
      const el = document.createElement('textarea');
      el.value = SAMPLE_STRUCTURE;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const executeImport = async (targetCol, questionsArray, { confirmAppend = false, createNewFirst = false } = {}) => {
    setIsImporting(true);
    setImportStatus({ type: 'loading', message: 'Validating and importing questions...' });

    try {
      if (createNewFirst) {
        await adminCreateCreditApi({
          displayName: displayName.trim(),
          collectionName: targetCol,
          category: category.trim() || 'General',
          description: description.trim(),
        });
      }

      const res = await adminImportQuestionsApi(targetCol, {
        questions: questionsArray,
        confirmAppend,
      });

      setImportStatus({
        type: 'success',
        message: `Successfully imported ${res.insertedCount} questions into "${targetCol}".`,
        detectedCount: res.detectedCount,
        insertedCount: res.insertedCount,
        failedCount: res.failedCount || 0,
        totalInCredit: res.totalInCredit,
        errors: [],
      });

      setImportText('');
      if (createNewFirst) {
        setDisplayName('');
        setCollectionName('');
        setCollectionEditedManually(false);
        setCategory('');
        setDescription('');
      }
      await onImportSuccess?.(targetCol);
    } catch (err) {
      if (err?.status === 401) {
        onAdminAuthExpired();
        return;
      }

      if (err?.status === 409 && err?.data?.requiresConfirmation) {
        setImportStatus(null);
        setConfirmAppendState({
          open: true,
          existingCount: err.data.existingCount,
          questions: questionsArray,
          collection: targetCol,
        });
        return;
      }

      const errList = err?.data?.validationErrors || [];
      setImportStatus({
        type: 'error',
        message: err?.message || 'Import failed.',
        detectedCount: err?.data?.detectedCount ?? questionsArray.length,
        insertedCount: err?.data?.insertedCount ?? 0,
        failedCount: err?.data?.failedCount ?? questionsArray.length,
        errors: errList,
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    setImportStatus(null);

    let targetCol = '';
    if (targetMode === 'new') {
      if (!displayName.trim()) {
        setImportStatus({ type: 'error', message: 'Credit display name is required.', errors: [] });
        return;
      }
      const colErr = validateCollectionNameInput(collectionName);
      if (colErr) {
        setImportStatus({ type: 'error', message: colErr, errors: [] });
        return;
      }
      if (creditsList.some((c) => c.collectionName === collectionName.trim())) {
        setImportStatus({
          type: 'error',
          message: `Collection "${collectionName.trim()}" already exists. Switch to "Existing Credit" to append questions.`,
          errors: [],
        });
        return;
      }
      targetCol = collectionName.trim();
    } else {
      if (!existingCollection) {
        setImportStatus({ type: 'error', message: 'Select an existing credit.', errors: [] });
        return;
      }
      targetCol = existingCollection;
    }

    const parsed = parseSafeImportText(importText);
    if (!parsed.ok) {
      setImportStatus({
        type: 'error',
        message: parsed.error,
        detectedCount: 0,
        insertedCount: 0,
        failedCount: 0,
        errors: [],
      });
      return;
    }

    if (parsed.duplicateQuestionNumbers?.length > 0) {
      setImportStatus({
        type: 'error',
        message: `Duplicate questionNumber(s) detected in batch: ${parsed.duplicateQuestionNumbers.join(', ')}. Each question in a credit must have a unique questionNumber.`,
        detectedCount: parsed.questions.length,
        insertedCount: 0,
        failedCount: parsed.questions.length,
        errors: [],
      });
      return;
    }

    await executeImport(targetCol, parsed.questions, {
      confirmAppend: false,
      createNewFirst: targetMode === 'new',
    });
  };

  return (
    <div className="space-y-6 pb-20 sm:pb-6">
      {/* B. MongoDB Structure Reference Panel (at top & easy to copy on mobile) */}
      <section className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              MongoDB Structure Reference
            </h2>
            <p className="text-xs text-slate-600 sm:text-sm">
              Copy this schema as a template. Only structured JSON question documents are imported safely.
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyStructure}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 sm:text-sm"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied!' : 'Copy Structure'}</span>
          </button>
        </div>

        <pre className="mt-3 max-h-64 max-w-full overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
          <code>{SAMPLE_STRUCTURE}</code>
        </pre>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowFieldTable((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
          >
            {showFieldTable ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            <span>{showFieldTable ? 'Hide Field Reference' : 'Show Field Reference'}</span>
          </button>

          {showFieldTable && (
            <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Field</th>
                    <th className="px-3 py-2 font-semibold">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {FIELD_DOCS.map((row) => (
                    <tr key={row.field}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-semibold text-indigo-700">
                        {row.field}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* A & C: Credit Info + Safe Import Editor */}
      <form onSubmit={handleImportSubmit} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            1. Credit Information
          </h2>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTargetMode('new')}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition ${
                targetMode === 'new'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Create New Credit
            </button>
            <button
              type="button"
              disabled={creditsList.length === 0}
              onClick={() => setTargetMode('existing')}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition disabled:opacity-40 ${
                targetMode === 'existing'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Import into Existing Credit
            </button>
          </div>

          {targetMode === 'new' ? (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="credit-display-name" className="mb-1 block text-sm font-medium text-slate-700">
                  Credit Display Name *
                </label>
                <input
                  id="credit-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => handleDisplayNameChange(e.target.value)}
                  placeholder="e.g. Java Programming"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="credit-collection-name" className="mb-1 block text-sm font-medium text-slate-700">
                  Collection Name *
                </label>
                <input
                  id="credit-collection-name"
                  type="text"
                  value={collectionName}
                  onChange={(e) => {
                    setCollectionEditedManually(true);
                    setCollectionName(e.target.value.toLowerCase());
                  }}
                  placeholder="e.g. java_programming"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {collectionValidationError ? (
                  <p className="mt-1 text-xs text-red-600">{collectionValidationError}</p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    Lowercase letters, numbers, underscores only (no spaces).
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="credit-category" className="mb-1 block text-sm font-medium text-slate-700">
                  Subject / Category
                </label>
                <input
                  id="credit-category"
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g. Programming"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="credit-description" className="mb-1 block text-sm font-medium text-slate-700">
                  Description <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="credit-description"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Java MCQ practice questions"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <label htmlFor="existing-credit-select" className="mb-1 block text-sm font-medium text-slate-700">
                Select Target Credit
              </label>
              <select
                id="existing-credit-select"
                value={existingCollection}
                onChange={(e) => setExistingCollection(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {creditsList.map((c) => (
                  <option key={c.collectionName} value={c.collectionName}>
                    {c.displayName} ({c.collectionName} — {c.questionCount ?? c.count ?? 0} questions)
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {/* C. MongoDB Import Query Editor */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                2. Paste Insertion Data
              </h2>
              <p className="text-xs text-slate-500 sm:text-sm">
                Paste a JSON array <code>[...]</code> or <code>db.&lt;collection&gt;.insertMany([...])</code> snippet. Destructive commands are blocked.
              </p>
            </div>

            {parsedPreview && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  parsedPreview.ok
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {parsedPreview.ok
                  ? `${parsedPreview.questions.length} question(s) detected`
                  : 'Parse error'}
              </span>
            )}
          </div>

          <textarea
            rows={11}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste your JSON array or insertMany([...]) questions here..."
            className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:text-sm"
          />

          {parsedPreview && !parsedPreview.ok && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 sm:text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{parsedPreview.error}</span>
            </div>
          )}

          {parsedPreview?.ok && parsedPreview.duplicateQuestionNumbers?.length > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 sm:text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Duplicate questionNumber(s) in batch:{' '}
                <strong>{parsedPreview.duplicateQuestionNumbers.join(', ')}</strong>
              </span>
            </div>
          )}

          {importStatus && (
            <div
              className={`mt-4 rounded-xl border p-4 text-sm ${
                importStatus.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : importStatus.type === 'loading'
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-900'
                    : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="flex items-start gap-2">
                {importStatus.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : importStatus.type === 'loading' ? (
                  <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-indigo-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">{importStatus.message}</p>
                  {importStatus.detectedCount !== undefined && (
                    <p className="text-xs">
                      Detected: {importStatus.detectedCount} • Inserted: {importStatus.insertedCount}{' '}
                      • Failed: {importStatus.failedCount}
                      {importStatus.totalInCredit !== undefined
                        ? ` • Total in Credit: ${importStatus.totalInCredit}`
                        : ''}
                    </p>
                  )}
                  {importStatus.errors?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs">
                      {importStatus.errors.slice(0, 10).map((errMsg, idx) => (
                        <li key={idx}>{errMsg}</li>
                      ))}
                      {importStatus.errors.length > 10 && (
                        <li>...and {importStatus.errors.length - 10} more error(s).</li>
                      )}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Sticky Mobile-Friendly Import Button */}
        <div className="sticky bottom-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-slate-600 sm:text-sm">
              {parsedPreview?.ok
                ? `Ready to import ${parsedPreview.questions.length} question(s).`
                : 'Paste valid question data above to enable import.'}
            </span>
            <button
              type="submit"
              disabled={isImporting || !importText.trim()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:bg-slate-300 sm:w-auto"
            >
              {isImporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Importing...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  <span>Import Questions</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Confirm Append to Non-Empty Credit */}
      <ConfirmDialog
        open={confirmAppendState.open}
        title={`Append to "${confirmAppendState.collection}"?`}
        message={`This credit already contains ${confirmAppendState.existingCount} questions. Confirm to append these ${confirmAppendState.questions.length} new questions without overwriting existing ones.`}
        confirmLabel="Confirm & Append"
        variant="primary"
        onConfirm={() => {
          const { collection, questions } = confirmAppendState;
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' });
          executeImport(collection, questions, { confirmAppend: true, createNewFirst: false });
        }}
        onCancel={() =>
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' })
        }
      />
    </div>
  );
}
