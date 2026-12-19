import { useState } from 'react';
import {
  Wand2,
  Upload,
  Globe,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  FileText,
} from 'lucide-react';
import {
  createBankApi,
  extractPdfWithGrokApi,
  importIntoBankApi,
} from '../api/client.js';
import QuestionReviewEditor, {
  sanitizeQuestionsForImport,
} from '../components/QuestionReviewEditor.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

export default function CreateQuestionBankPage({
  ownedBanks = [],
  onCreatedSuccess,
  onAuthExpired,
}) {
  const [targetMode, setTargetMode] = useState('new'); // 'new' | 'existing'
  const [existingCollection, setExistingCollection] = useState(
    ownedBanks[0]?.collectionName || ''
  );

  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC'); // 'PUBLIC' | 'PRIVATE'

  const [selectedPdfFile, setSelectedPdfFile] = useState(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [extractionProgress, setExtractionProgress] = useState({
    percent: 0,
    stage: '',
    message: '',
    currentBatch: 0,
    totalBatches: 0,
    extractedSoFar: 0,
  });
  const [extractionMeta, setExtractionMeta] = useState(null);
  const [extractedQuestions, setExtractedQuestions] = useState(null);

  const [isSaving, setIsSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [confirmAppendState, setConfirmAppendState] = useState({
    open: false,
    existingCount: 0,
    questions: [],
    collection: '',
  });

  const handleFilePicked = (file) => {
    setSelectedPdfFile(file);
    setExtractedQuestions(null);
    setExtractionMeta(null);
    setStatusBanner(null);

    if (file && !displayName.trim()) {
      const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      setDisplayName(cleanTitle);
    }
  };

  const handleExtractPdf = async () => {
    setStatusBanner(null);
    if (!selectedPdfFile) {
      setStatusBanner({
        type: 'error',
        message: 'Please select a PDF file first.',
      });
      return;
    }

    setIsExtractingPdf(true);
    setExtractionProgress({
      percent: 4,
      stage: 'uploading',
      message: 'Uploading PDF to server...',
      currentBatch: 0,
      totalBatches: 0,
      extractedSoFar: 0,
    });
    try {
      const effectiveName =
        displayName.trim() || selectedPdfFile.name.replace(/\.pdf$/i, '').trim();

      const res = await extractPdfWithGrokApi(
        selectedPdfFile,
        {
          displayName: effectiveName,
          category: category.trim(),
        },
        {
          onProgress: (evt) => {
            setExtractionProgress((prev) => ({
              percent: typeof evt.percent === 'number' ? evt.percent : prev.percent,
              stage: evt.stage || prev.stage,
              message: evt.message || prev.message,
              currentBatch: evt.currentBatch ?? prev.currentBatch,
              totalBatches: evt.totalBatches ?? prev.totalBatches,
              extractedSoFar: evt.extractedSoFar ?? prev.extractedSoFar,
            }));
          },
        }
      );

      if (!displayName.trim()) {
        setDisplayName(effectiveName);
      }

      setExtractionMeta(res);
      setExtractedQuestions(res.questions || []);

      if ((res.questions || []).length === 0) {
        setStatusBanner({
          type: 'error',
          message: 'No MCQs could be detected in this PDF. Try a PDF with selectable text.',
        });
      } else {
        setStatusBanner({
          type: 'success',
          message: `Ready! Extracted ${res.totalExtracted} questions across ${res.totalPages} page(s). Review or click Save Question Bank below.`,
        });
      }
    } catch (err) {
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      setStatusBanner({
        type: 'error',
        message: err?.message || 'Automatic PDF extraction failed.',
      });
    } finally {
      setIsExtractingPdf(false);
    }
  };

  const handleSaveBank = async ({ confirmAppend = false } = {}) => {
    setStatusBanner(null);
    const sanitized = sanitizeQuestionsForImport(extractedQuestions || []);

    if (sanitized.length === 0) {
      setStatusBanner({
        type: 'error',
        message: 'No approved questions to save.',
      });
      return;
    }

    if (targetMode === 'new' && (!displayName.trim() || displayName.trim().length < 2)) {
      setStatusBanner({
        type: 'error',
        message: 'Please enter a Question Bank Name (at least 2 characters).',
      });
      return;
    }

    setIsSaving(true);
    try {
      if (targetMode === 'new') {
        const res = await createBankApi({
          displayName: displayName.trim(),
          category: category.trim() || 'General',
          visibility,
          importMethod: 'ai_pdf',
          questions: sanitized,
        });

        setStatusBanner({
          type: 'success',
          message: `Saved "${res.bank.displayName}" (${res.bank.visibility}) with ${res.insertedCount} questions!`,
        });
        setDisplayName('');
        setCategory('');
        setSelectedPdfFile(null);
        setExtractedQuestions(null);
        setExtractionMeta(null);
        await onCreatedSuccess?.(res.bank);
      } else {
        const res = await importIntoBankApi(existingCollection, {
          questions: sanitized,
          confirmAppend,
        });
        setStatusBanner({
          type: 'success',
          message: `Added ${res.insertedCount} questions (total in bank: ${res.totalQuestionsInBank}).`,
        });
        setSelectedPdfFile(null);
        setExtractedQuestions(null);
        setExtractionMeta(null);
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
        });
        return;
      }
      setStatusBanner({
        type: 'error',
        message: err?.message || 'Failed to save question bank.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Wand2 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Create Question Bank from PDF
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Upload any MCQ PDF and AI automatically extracts questions, options, code snippets, and answer keys.
            </p>
          </div>
        </div>

        {ownedBanks.length > 0 && (
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTargetMode('new')}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition sm:text-sm ${
                targetMode === 'new'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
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
              className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition sm:text-sm ${
                targetMode === 'existing'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Add to Existing Bank
            </button>
          </div>
        )}

        {targetMode === 'new' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Question Bank Name *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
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
                placeholder="e.g. Programming, Aptitude"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-base"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility('PUBLIC')}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                  visibility === 'PUBLIC'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <Globe className="h-5 w-5 shrink-0 text-indigo-600" />
                <div>
                  <span className="block text-sm font-bold text-slate-900">Public</span>
                  <span className="text-xs text-slate-500">Everyone can practice</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('PRIVATE')}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                  visibility === 'PRIVATE'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <Lock className="h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <span className="block text-sm font-bold text-slate-900">Private</span>
                  <span className="text-xs text-slate-500">Only visible to you</span>
                </div>
              </button>
            </div>
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
              Target Question Bank
            </label>
            <select
              value={existingCollection}
              onChange={(e) => setExistingCollection(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {ownedBanks.map((b) => (
                <option key={b.collectionName} value={b.collectionName}>
                  {b.displayName} ({b.visibility}) — {b.questionCount ?? 0} questions
                </option>
              ))}
            </select>
          </div>
        )}

        {/* PDF Upload Dropzone */}
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-6 text-center">
          <FileText className="mx-auto h-9 w-9 text-indigo-500" />
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {selectedPdfFile ? selectedPdfFile.name : 'Select your MCQ PDF file'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Supports PDFs up to 15 MB. Questions with diagrams or missing keys are automatically flagged for review.
          </p>

          <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-100">
              <Upload className="h-4 w-4" />
              <span>{selectedPdfFile ? 'Change PDF' : 'Choose PDF'}</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="button"
              disabled={!selectedPdfFile || isExtractingPdf}
              onClick={handleExtractPdf}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:bg-slate-300"
            >
              {isExtractingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing PDF...</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>Extract Questions with AI</span>
                </>
              )}
            </button>
          </div>

          {isExtractingPdf && (
            <div className="mx-auto mt-5 max-w-lg rounded-xl border border-indigo-200 bg-white p-4 text-left shadow-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                <span className="truncate">
                  {extractionProgress.message || 'Processing PDF...'}
                </span>
                <span className="shrink-0 text-indigo-700">
                  {Math.min(100, Math.max(0, extractionProgress.percent))}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.max(0, extractionProgress.percent))}
                className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    extractionProgress.stage === 'rate_limit_wait'
                      ? 'bg-amber-500'
                      : 'bg-indigo-600'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(4, extractionProgress.percent))}%`,
                  }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {extractionProgress.totalBatches > 0
                    ? `Batch ${extractionProgress.currentBatch} of ${extractionProgress.totalBatches}`
                    : 'Initializing AI extraction'}
                </span>
                <span className="font-semibold text-emerald-700">
                  {extractionProgress.extractedSoFar} question
                  {extractionProgress.extractedSoFar === 1 ? '' : 's'} detected
                </span>
              </div>
            </div>
          )}
        </div>

        {statusBanner && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs sm:text-sm ${
              statusBanner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            )}
            <span className="font-medium">{statusBanner.message}</span>
          </div>
        )}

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
      </section>

      {extractedQuestions && extractedQuestions.length > 0 && (
        <div className="space-y-4">
          <QuestionReviewEditor
            questions={extractedQuestions}
            onChangeQuestions={setExtractedQuestions}
            title="Review Extracted Questions"
          />

          <div className="sticky bottom-3 z-20 flex justify-end rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveBank()}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:bg-slate-300 sm:w-auto sm:text-base"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving Question Bank...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Save {extractedQuestions.filter((q) => !q._rejected).length} Questions
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmAppendState.open}
        title="Add Questions to Existing Bank?"
        message={`This bank already has ${confirmAppendState.existingCount} questions. Append ${confirmAppendState.questions.length} new questions?`}
        confirmLabel="Append Questions"
        onConfirm={() => {
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' });
          handleSaveBank({ confirmAppend: true });
        }}
        onCancel={() =>
          setConfirmAppendState({ open: false, existingCount: 0, questions: [], collection: '' })
        }
      />
    </div>
  );
}
