import { useState, useMemo } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  FileCode2,
  Wand2,
  Upload,
  Globe,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Eye,
} from 'lucide-react';
import {
  createBankApi,
  extractPdfWithGrokApi,
  importIntoBankApi,
} from '../api/client.js';
import { buildPdfImportPrompt } from '../utils/promptGenerator.js';
import {
  parseSafeImportText,
  slugifyCollectionName,
  validateCollectionNameInput,
} from '../utils/safeImportParser.js';
import QuestionReviewEditor, {
  sanitizeQuestionsForImport,
} from '../components/QuestionReviewEditor.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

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
  { field: 'questionNumber', purpose: 'Sequential question number' },
  { field: 'question', purpose: 'Actual question text' },
  { field: 'options', purpose: 'Array of { key, text } choices' },
  { field: 'correctAnswer', purpose: 'Correct option key (optional if missing)' },
  { field: 'explanation', purpose: 'Optional short explanation' },
  { field: 'codeSnippet', purpose: 'Optional formatted programming code' },
  { field: 'needsReview', purpose: 'Boolean flag for manual review' },
  { field: 'reviewNote', purpose: 'Reason for review (image/missing key)' },
];

export default function CreateQuestionBankPage({
  ownedBanks = [],
  isAdminMode = false,
  onCreatedSuccess,
  onAuthExpired,
}) {
  // Prompt Generator (top collapsible card)
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [customPromptOverride, setCustomPromptOverride] = useState(null);

  // Target & Metadata
  const [targetMode, setTargetMode] = useState('new'); // 'new' | 'existing'
  const [existingCollection, setExistingCollection] = useState(
    ownedBanks[0]?.collectionName || ''
  );
  const [displayName, setDisplayName] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [collectionEditedManually, setCollectionEditedManually] = useState(false);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC'); // 'PUBLIC' | 'PRIVATE'

  // Method switcher: 'ai_pdf' | 'manual'
  const [creationMethod, setCreationMethod] = useState('ai_pdf');

  // Method A: Manual Import
  const [showStructureRef, setShowStructureRef] = useState(false);
  const [structureCopied, setStructureCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [manualPreviewQuestions, setManualPreviewQuestions] = useState(null);

  // Method B: Grok AI PDF Import
  const [selectedPdfFile, setSelectedPdfFile] = useState(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [extractionStage, setExtractionStage] = useState('');
  const [extractionMeta, setExtractionMeta] = useState(null);
  const [aiPreviewQuestions, setAiPreviewQuestions] = useState(null);

  // Shared Save State
  const [isSaving, setIsSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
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

  const generatedPrompt = useMemo(() => {
    if (customPromptOverride !== null) return customPromptOverride;
    return buildPdfImportPrompt({
      creditName: displayName,
      collectionName,
      description: description || category,
    });
  }, [customPromptOverride, displayName, collectionName, description, category]);

  const collectionValidationError = useMemo(() => {
    if (!isAdminMode || targetMode !== 'new' || !collectionName) return '';
    return validateCollectionNameInput(collectionName);
  }, [isAdminMode, targetMode, collectionName]);

  const parsedManual = useMemo(() => {
    if (!importText.trim()) return null;
    return parseSafeImportText(importText);
  }, [importText]);

  const copyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  const handleLoadManualPreview = () => {
    setStatusBanner(null);
    if (!parsedManual?.ok) {
      setStatusBanner({
        type: 'error',
        message: parsedManual?.error || 'Paste valid JSON or insertMany([...]) questions first.',
      });
      return;
    }
    setManualPreviewQuestions(parsedManual.questions);
  };

  const handleExtractPdfWithGrok = async () => {
    setStatusBanner(null);
    if (!selectedPdfFile) {
      setStatusBanner({
        type: 'error',
        message: 'Please choose a PDF file to process.',
      });
      return;
    }

    setIsExtractingPdf(true);
    setExtractionStage('Uploading PDF and extracting pages with PDF.js...');
    try {
      const timer = setTimeout(() => {
        setExtractionStage('Analyzing pages and extracting MCQs with Grok AI...');
      }, 1400);

      const res = await extractPdfWithGrokApi(selectedPdfFile, {
        displayName: displayName.trim() || selectedPdfFile.name.replace(/\.pdf$/i, ''),
        category: category.trim(),
        description: description.trim(),
      });
      clearTimeout(timer);

      if (!displayName.trim()) {
        const autoName = selectedPdfFile.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
        handleDisplayNameChange(autoName);
      }

      setExtractionMeta(res);
      setAiPreviewQuestions(res.questions || []);

      if ((res.questions || []).length === 0) {
        setStatusBanner({
          type: 'error',
          message: 'No MCQs were detected in the uploaded PDF. Check the PDF formatting or use the Import Prompt option.',
        });
      } else {
        setStatusBanner({
          type: 'success',
          message: `Extracted ${res.totalExtracted} questions across ${res.totalPages} page(s). Review below before saving.`,
        });
      }
    } catch (err) {
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      setStatusBanner({
        type: 'error',
        message: err?.message || 'PDF extraction failed.',
      });
    } finally {
      setIsExtractingPdf(false);
      setExtractionStage('');
    }
  };

  const commitSaveQuestions = async (questionsArray, methodUsed, { confirmAppend = false } = {}) => {
    setStatusBanner(null);

    if (targetMode === 'new') {
      if (!displayName.trim() || displayName.trim().length < 2) {
        setStatusBanner({
          type: 'error',
          message: 'Please enter a Question Bank Name (at least 2 characters).',
        });
        return;
      }
      if (collectionValidationError) {
        setStatusBanner({ type: 'error', message: collectionValidationError });
        return;
      }
    } else if (!existingCollection) {
      setStatusBanner({
        type: 'error',
        message: 'Please select an existing question bank to import into.',
      });
      return;
    }

    const sanitized = sanitizeQuestionsForImport(questionsArray);
    if (sanitized.length === 0) {
      setStatusBanner({
        type: 'error',
        message: 'There are 0 approved questions to save.',
      });
      return;
    }

    setIsSaving(true);
    try {
      if (targetMode === 'new') {
        const res = await createBankApi({
          displayName: displayName.trim(),
          collectionName: isAdminMode ? collectionName.trim() : '',
          category: category.trim() || 'General',
          description: description.trim(),
          visibility,
          importMethod: methodUsed,
          questions: sanitized,
        });

        setStatusBanner({
          type: 'success',
          message: `Created "${res.bank.displayName}" (${res.bank.visibility}) with ${res.insertedCount} questions.`,
        });
        setImportText('');
        setManualPreviewQuestions(null);
        setAiPreviewQuestions(null);
        setExtractionMeta(null);
        setSelectedPdfFile(null);
        await onCreatedSuccess?.(res.bank);
      } else {
        const res = await importIntoBankApi(existingCollection, {
          questions: sanitized,
          confirmAppend,
        });
        setStatusBanner({
          type: 'success',
          message: `Imported ${res.insertedCount} questions (total in bank: ${res.totalQuestionsInBank}).`,
        });
        setImportText('');
        setManualPreviewQuestions(null);
        setAiPreviewQuestions(null);
        setExtractionMeta(null);
        setSelectedPdfFile(null);
        await onCreatedSuccess?.({ collectionName: existingCollection });
      }
    } catch (err) {
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (err?.status === 409 && err?.data?.requiresConfirmation) {
        setConfirmAppendState({
          open: true,
          existingCount: err.data.existingCount,
          questions: sanitized,
          collection: existingCollection,
          methodUsed,
        });
        return;
      }
      const details = err?.data?.validationErrors?.slice(0, 6) || [];
      setStatusBanner({
        type: 'error',
        message: err?.message || 'Failed to save question bank.',
        details,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Generate Import Prompt Panel (Top of Page) */}
      <section className="rounded-2xl border border-indigo-200 bg-white shadow-xs">
        <button
          type="button"
          onClick={() => setPromptOpen((v) => !v)}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left sm:px-6"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Generate Import Prompt
              </h2>
              <p className="text-xs text-slate-500">
                Copy an external AI prompt to convert any MCQ PDF into MongoDB insert syntax.
              </p>
            </div>
          </div>
          {promptOpen ? (
            <ChevronUp className="h-5 w-5 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" />
          )}
        </button>

        {promptOpen && (
          <div className="border-t border-slate-200 p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Automatically reflects your entered bank name & subject below. Paste into ChatGPT/AI with your PDF attached, then use Method A (Manual Import).
              </p>
              <div className="flex items-center gap-2">
                {customPromptOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomPromptOverride(null)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Regenerate</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => copyText(generatedPrompt, setPromptCopied)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {promptCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{promptCopied ? 'Copied Prompt' : 'Copy Prompt'}</span>
                </button>
              </div>
            </div>
            <textarea
              rows={9}
              value={generatedPrompt}
              onChange={(e) => setCustomPromptOverride(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        )}
      </section>

      {/* 2. Question Bank Metadata & Visibility */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
              Create or Import Question Bank
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              Set your bank details and visibility, then import manually or extract automatically with Grok AI.
            </p>
          </div>
        </div>

        {ownedBanks.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTargetMode('new')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold sm:text-sm ${
                targetMode === 'new'
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Create New Bank
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetMode('existing');
                if (!existingCollection && ownedBanks[0]) {
                  setExistingCollection(ownedBanks[0].collectionName);
                }
              }}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold sm:text-sm ${
                targetMode === 'existing'
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Add to Existing Bank
            </button>
          </div>
        )}

        {targetMode === 'new' ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Question Bank Name *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => handleDisplayNameChange(e.target.value)}
                placeholder="e.g. Java Programming"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-base"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Subject / Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Programming, Computer Science"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-base"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Description (optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary of syllabus or exam focus"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-base"
              />
            </div>

            {isAdminMode && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                  Collection Name (Admin optional slug)
                </label>
                <input
                  type="text"
                  value={collectionName}
                  onChange={(e) => {
                    setCollectionEditedManually(true);
                    setCollectionName(e.target.value.toLowerCase());
                  }}
                  placeholder="java_programming"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {collectionValidationError && (
                  <p className="mt-1 text-xs font-medium text-red-600">
                    {collectionValidationError}
                  </p>
                )}
              </div>
            )}

            {/* Public vs Private Visibility */}
            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm">
                Visibility
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setVisibility('PUBLIC')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    visibility === 'PUBLIC'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <Globe className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                  <div>
                    <span className="block text-sm font-bold text-slate-900">Public Question Bank</span>
                    <span className="text-xs text-slate-600">
                      Visible and available for practice by all registered users. Only you & admins can edit or delete.
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('PRIVATE')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    visibility === 'PRIVATE'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <span className="block text-sm font-bold text-slate-900">Private Question Bank</span>
                    <span className="text-xs text-slate-600">
                      Hidden from public listings. Only visible to you (and platform administrators).
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
              Select Target Question Bank
            </label>
            <select
              value={existingCollection}
              onChange={(e) => setExistingCollection(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-base"
            >
              {ownedBanks.map((b) => (
                <option key={b.collectionName} value={b.collectionName}>
                  {b.displayName} ({b.visibility}) — {b.questionCount ?? 0} questions
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {/* 3. Creation Method Tabs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setCreationMethod('ai_pdf')}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
              creationMethod === 'ai_pdf'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Wand2 className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-sm font-bold text-slate-900">
                Method B: Automatic PDF Import (Grok AI)
              </span>
              <span className="text-xs text-slate-600">
                Upload a PDF to extract, preview, edit, and approve MCQs automatically.
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCreationMethod('manual')}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
              creationMethod === 'manual'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <FileCode2 className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-sm font-bold text-slate-900">
                Method A: Manual Import (MongoDB / JSON)
              </span>
              <span className="text-xs text-slate-600">
                Paste a generated insertMany([...]) query or JSON question array.
              </span>
            </div>
          </button>
        </div>

        {statusBanner && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-xs sm:text-sm ${
              statusBanner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2 font-semibold">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{statusBanner.message}</span>
            </div>
            {Array.isArray(statusBanner.details) && statusBanner.details.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-6 text-xs">
                {statusBanner.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* METHOD A: MANUAL IMPORT */}
        {creationMethod === 'manual' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowStructureRef((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-800 sm:text-sm"
              >
                <span>Expected MongoDB Document Structure Reference</span>
                {showStructureRef ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showStructureRef && (
                <div className="border-t border-slate-200 p-4 space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => copyText(SAMPLE_STRUCTURE, setStructureCopied)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white"
                    >
                      {structureCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{structureCopied ? 'Copied' : 'Copy Structure'}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">
                    <code>{SAMPLE_STRUCTURE}</code>
                  </pre>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {FIELD_DOCS.map((row) => (
                      <div key={row.field} className="rounded-lg bg-white px-3 py-1.5 text-xs border border-slate-200">
                        <code className="font-semibold text-indigo-700">{row.field}</code>:{' '}
                        <span className="text-slate-600">{row.purpose}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 sm:text-sm">
                  Paste MongoDB insertMany([...]) Query or JSON Array
                </label>
                {parsedManual && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      parsedManual.ok
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {parsedManual.ok
                      ? `${parsedManual.questions.length} question(s) detected`
                      : 'Validation warning'}
                  </span>
                )}
              </div>

              <textarea
                rows={10}
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setManualPreviewQuestions(null);
                }}
                placeholder={`Paste db.collection.insertMany([ ... ]) or [ { "questionNumber": 1, ... } ]`}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:text-sm"
              />

              {parsedManual && !parsedManual.ok && (
                <p className="mt-1.5 text-xs font-medium text-red-600">{parsedManual.error}</p>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={!parsedManual?.ok}
                onClick={handleLoadManualPreview}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Eye className="h-4 w-4" />
                <span>Preview & Edit Questions</span>
              </button>

              <button
                type="button"
                disabled={isSaving || (!manualPreviewQuestions && !parsedManual?.ok)}
                onClick={() =>
                  commitSaveQuestions(
                    manualPreviewQuestions || parsedManual?.questions || [],
                    'manual'
                  )
                }
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:bg-slate-300"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving Question Bank...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>
                      Save {(manualPreviewQuestions || parsedManual?.questions || []).filter((q) => !q._rejected).length || ''} Question Bank
                    </span>
                  </>
                )}
              </button>
            </div>

            {manualPreviewQuestions && (
              <QuestionReviewEditor
                questions={manualPreviewQuestions}
                onChangeQuestions={setManualPreviewQuestions}
                title="Manual Import Preview"
              />
            )}
          </div>
        )}

        {/* METHOD B: AUTOMATIC PDF IMPORT (GROK AI) */}
        {creationMethod === 'ai_pdf' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center">
              <Wand2 className="mx-auto h-8 w-8 text-indigo-600" />
              <h3 className="mt-2 text-sm font-bold text-slate-900 sm:text-base">
                Upload PDF Question Bank
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Grok AI extracts MCQs, options, code snippets, and answer keys while flagging diagrams or missing answers for your review (max 15 MB).
              </p>

              <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-100">
                  <Upload className="h-4 w-4" />
                  <span>{selectedPdfFile ? selectedPdfFile.name : 'Choose PDF File'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setSelectedPdfFile(file);
                      setAiPreviewQuestions(null);
                      setExtractionMeta(null);
                      setStatusBanner(null);
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={!selectedPdfFile || isExtractingPdf}
                  onClick={handleExtractPdfWithGrok}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:bg-slate-300"
                >
                  {isExtractingPdf ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Extracting with Grok AI...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" />
                      <span>Extract Questions with AI</span>
                    </>
                  )}
                </button>
              </div>

              {isExtractingPdf && extractionStage && (
                <p className="mt-3 text-xs font-medium text-indigo-700">{extractionStage}</p>
              )}
            </div>

            {extractionMeta && Array.isArray(extractionMeta.warnings) && extractionMeta.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <strong className="block font-semibold">Extraction Notes:</strong>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {extractionMeta.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {aiPreviewQuestions && aiPreviewQuestions.length > 0 && (
              <div className="space-y-4">
                <QuestionReviewEditor
                  questions={aiPreviewQuestions}
                  onChangeQuestions={setAiPreviewQuestions}
                  title="AI Extracted Questions — Review & Approve"
                />

                <div className="sticky bottom-3 z-20 flex justify-end rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => commitSaveQuestions(aiPreviewQuestions, 'ai_pdf')}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:bg-slate-300 sm:w-auto sm:text-base"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Saving Approved Questions...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          Approve & Save{' '}
                          {aiPreviewQuestions.filter((q) => !q._rejected).length} Questions to MongoDB
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmAppendState.open}
        title="Append to Existing Bank?"
        message={`This question bank already contains ${confirmAppendState.existingCount} questions. Do you want to append these ${confirmAppendState.questions.length} new questions?`}
        confirmLabel="Append Questions"
        onConfirm={() => {
          const payload = { ...confirmAppendState };
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' });
          commitSaveQuestions(payload.questions, payload.methodUsed || 'manual', {
            confirmAppend: true,
          });
        }}
        onCancel={() =>
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' })
        }
      />
    </div>
  );
}
