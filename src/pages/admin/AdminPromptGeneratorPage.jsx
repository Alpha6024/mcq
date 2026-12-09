import { useState, useEffect, useMemo } from 'react';
import { Copy, Check, RefreshCw, Sparkles, AlertCircle } from 'lucide-react';
import { buildPdfImportPrompt } from '../../utils/promptGenerator.js';
import {
  slugifyCollectionName,
  validateCollectionNameInput,
} from '../../utils/safeImportParser.js';

export default function AdminPromptGeneratorPage() {
  const [creditName, setCreditName] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [collectionEditedManually, setCollectionEditedManually] = useState(false);
  const [description, setDescription] = useState('');
  const [promptText, setPromptText] = useState(() => buildPdfImportPrompt());
  const [hasCustomEdits, setHasCustomEdits] = useState(false);
  const [copied, setCopied] = useState(false);

  const collectionError = useMemo(() => {
    if (!collectionName.trim()) return '';
    return validateCollectionNameInput(collectionName);
  }, [collectionName]);

  // Keep prompt synchronized with inputs unless admin manually customized the prompt text
  useEffect(() => {
    if (!hasCustomEdits) {
      setPromptText(
        buildPdfImportPrompt({
          creditName,
          collectionName,
          description,
        })
      );
    }
  }, [creditName, collectionName, description, hasCustomEdits]);

  const handleCreditNameChange = (value) => {
    setCreditName(value);
    if (!collectionEditedManually) {
      setCollectionName(slugifyCollectionName(value));
    }
  };

  const handleRegenerate = () => {
    setHasCustomEdits(false);
    setPromptText(
      buildPdfImportPrompt({
        creditName,
        collectionName,
        description,
      })
    );
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = promptText;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const displayCredit = creditName.trim() || '[CREDIT_NAME]';
  const displayCollection = collectionName.trim() || '[COLLECTION_NAME]';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Generate PDF Import Prompt
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              Enter your new credit details to generate a ready-to-copy prompt for ChatGPT. Attach your PDF there, paste this prompt, and copy the returned query back into <strong>Add Credit / Import</strong>.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="prompt-credit-name"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Credit Name
            </label>
            <input
              id="prompt-credit-name"
              type="text"
              value={creditName}
              onChange={(e) => handleCreditNameChange(e.target.value)}
              placeholder="e.g. Java Programming"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="prompt-collection-name"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Collection Name
            </label>
            <input
              id="prompt-collection-name"
              type="text"
              value={collectionName}
              onChange={(e) => {
                setCollectionEditedManually(true);
                setCollectionName(e.target.value.toLowerCase());
              }}
              placeholder="e.g. java_programming"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            {collectionError ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{collectionError}</span>
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                Lowercase letters, numbers, and underscores only.
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="prompt-description"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Subject / Description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="prompt-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Core Java OOP, Exceptions, and Collections"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-900">Generated Prompt</span>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              Credit: {displayCredit}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
              Collection: {displayCollection}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRegenerate}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Regenerate Prompt</span>
            </button>

            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 sm:text-sm"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied!' : 'Copy Prompt'}</span>
            </button>
          </div>
        </div>

        <textarea
          rows={16}
          value={promptText}
          onChange={(e) => {
            setHasCustomEdits(true);
            setPromptText(e.target.value);
          }}
          aria-label="Generated PDF Import Prompt"
          className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:text-sm"
        />
      </section>
    </div>
  );
}
