import { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Send,
  Grid,
  CheckCircle2,
  XCircle,
  MinusCircle,
  ArrowLeft,
  Volume2,
  VolumeX,
  Info,
  Loader2,
} from 'lucide-react';
import { useSound } from '../hooks/useSound.js';
import RichQuestionText from '../components/RichQuestionText.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

function getAcceptedAnswerSet(question, evalItem) {
  const set = new Set();
  const sources = [evalItem, question];
  for (const src of sources) {
    if (!src) continue;
    if (Array.isArray(src.acceptedAnswers)) {
      for (const a of src.acceptedAnswers) {
        if (a) set.add(String(a).toUpperCase());
      }
    }
    if (src.correctAnswer) {
      set.add(String(src.correctAnswer).toUpperCase());
    }
    if (src.correctOption) {
      set.add(String(src.correctOption).toUpperCase());
    }
  }
  return set;
}

export default function TestRunnerPage({
  modeLabel,
  questions,
  answers,
  evaluations = {},
  checkingQuestionId = null,
  currentIndex,
  onSelectAnswer,
  onChangeIndex,
  onSubmitTest,
  isSubmitting = false,
  submitError = '',
  isReviewMode = false,
  reviewFilter = 'all', // 'all' | 'wrong'
  reviewSessionId = '',
  onBackToResults,
}) {
  const [showPalette, setShowPalette] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const { enabled: soundEnabled, volume: soundVolume, toggleEnabled, setEnabled, setVolume, playSound } =
    useSound();
  const lastPlayedReviewKeyRef = useRef('');

  const isMuted = !soundEnabled || soundVolume === 0;

  // In review mode, optionally show only wrong & unanswered questions
  const displayItems = isReviewMode
    ? questions
        .map((q, originalIdx) => ({ q, originalIdx }))
        .filter(({ q }) => {
          if (reviewFilter !== 'wrong') return true;
          const selected = answers[q.id] || '';
          const accepted = getAcceptedAnswerSet(q, evaluations[q.id]);
          return !selected || !accepted.has(selected);
        })
    : questions.map((q, originalIdx) => ({ q, originalIdx }));

  const safeIndex = Math.min(Math.max(0, currentIndex), Math.max(0, displayItems.length - 1));
  const currentEntry = displayItems[safeIndex];
  const currentQuestion = currentEntry?.q;

  const totalCount = displayItems.length;
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const unansweredCount = questions.length - answeredCount;
  const progressPct =
    totalCount > 0 ? Math.round(((safeIndex + 1) / totalCount) * 100) : 0;

  const selectedOption = currentQuestion ? answers[currentQuestion.id] || '' : '';
  const instantEval = currentQuestion ? evaluations[currentQuestion.id] || null : null;
  const isQuestionEvaluated = isReviewMode || Boolean(instantEval);
  const isCheckingThis = Boolean(currentQuestion && checkingQuestionId === currentQuestion.id);

  const acceptedSet = getAcceptedAnswerSet(currentQuestion, instantEval);
  const isSelectedCorrect = Boolean(selectedOption && acceptedSet.has(selectedOption));

  // Play evaluation sound ONLY in post-submission review mode when stepping through reviewed questions.
  // During live test, sound plays directly on option click in App.handleSelectAnswer.
  useEffect(() => {
    if (!isReviewMode || !currentQuestion) {
      lastPlayedReviewKeyRef.current = '';
      return;
    }

    const reviewKey = `${reviewSessionId}:${reviewFilter}:${currentQuestion.id}:${safeIndex}`;
    if (lastPlayedReviewKeyRef.current === reviewKey) {
      return;
    }
    lastPlayedReviewKeyRef.current = reviewKey;

    if (!selectedOption) return;
    if (acceptedSet.size > 0 && acceptedSet.has(selectedOption)) {
      playSound('correct');
    } else {
      playSound('wrong');
    }
  }, [
    isReviewMode,
    reviewSessionId,
    reviewFilter,
    currentQuestion,
    safeIndex,
    selectedOption,
    acceptedSet,
    playSound,
  ]);

  if (!currentQuestion) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-base font-medium text-slate-700">No questions to display.</p>
        {isReviewMode && (
          <button
            type="button"
            onClick={onBackToResults}
            className="mt-4 min-h-[44px] rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white"
          >
            Back to Results
          </button>
        )}
      </div>
    );
  }

  const options = currentQuestion.options || [];
  const hasOptions = options.length > 0;
  const creditLabel =
    currentQuestion.creditName ||
    currentQuestion.collectionName ||
    (currentQuestion.creditId ? `Credit ${currentQuestion.creditId}` : 'Question Bank');
  const qText = currentQuestion.question ?? currentQuestion.questionText ?? '';
  const revealedAnswerText = instantEval?.answerText || currentQuestion.answerText || '';
  const revealedExplanation = instantEval?.explanation || currentQuestion.explanation || '';

  const handleOptionClick = (optionKey) => {
    if (isQuestionEvaluated || isCheckingThis) return;
    onSelectAnswer(currentQuestion, optionKey);
  };

  const handleNext = () => {
    if (safeIndex < totalCount - 1) {
      onChangeIndex(safeIndex + 1);
    }
  };

  const handlePrev = () => {
    if (safeIndex > 0) {
      onChangeIndex(safeIndex - 1);
    }
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:gap-4">
      {/* Top Progress & Mode Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 sm:text-sm">
              Question {safeIndex + 1} of {totalCount}
            </span>
            <span className="text-xs font-medium text-slate-600 sm:text-sm">
              {modeLabel}
            </span>
            {isReviewMode && (
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                {reviewFilter === 'wrong' ? 'Wrong & Unanswered Review' : 'Full Review'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isReviewMode && (
              <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                Answered: {answeredCount}/{questions.length}
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                if (isMuted && soundVolume === 0) {
                  setVolume(70);
                  setEnabled(true);
                } else {
                  toggleEnabled();
                }
              }}
              aria-label={isMuted ? 'Unmute test sounds' : 'Mute test sounds'}
              title={isMuted ? 'Sound muted (tap to unmute)' : 'Mute sounds'}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-2.5 text-xs font-semibold transition ${
                isMuted
                  ? 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Grid className="h-4 w-4" />
              <span className="hidden sm:inline">Questions</span>
            </button>

            {isReviewMode ? (
              <button
                type="button"
                onClick={onBackToResults}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Results</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmSubmitOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
              >
                <Send className="h-4 w-4" />
                <span>{isSubmitting ? 'Submitting...' : 'Submit Test'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Progress Indicator */}
        <div className="mt-2.5 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-slate-600">{progressPct}%</span>
        </div>

        {submitError && (
          <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 sm:text-sm">
            {submitError}
          </div>
        )}

        {/* Collapsible Question Navigator Palette */}
        {showPalette && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>Jump to question</span>
              <span>
                {answeredCount} answered • {unansweredCount} remaining
              </span>
            </div>
            <div className="grid max-h-40 grid-cols-6 gap-1.5 overflow-y-auto sm:grid-cols-10 md:grid-cols-12">
              {displayItems.map((entry, idx) => {
                const ans = answers[entry.q.id] || '';
                const evalEntry = evaluations[entry.q.id];
                const isCurrent = idx === safeIndex;
                const entryAccepted = getAcceptedAnswerSet(entry.q, evalEntry);

                let pillClass = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
                if (isReviewMode || evalEntry) {
                  if (!ans) {
                    pillClass = 'border-amber-300 bg-amber-50 text-amber-800';
                  } else if (entryAccepted.has(ans)) {
                    pillClass = 'border-emerald-400 bg-emerald-50 text-emerald-800';
                  } else {
                    pillClass = 'border-red-400 bg-red-50 text-red-800';
                  }
                } else if (ans) {
                  pillClass = 'border-indigo-300 bg-indigo-50 text-indigo-800';
                }

                if (isCurrent) {
                  pillClass += ' ring-2 ring-indigo-600 font-bold';
                }

                return (
                  <button
                    key={entry.q.id}
                    type="button"
                    onClick={() => {
                      onChangeIndex(idx);
                      setShowPalette(false);
                    }}
                    className={`flex min-h-[40px] items-center justify-center rounded-lg border text-xs font-medium ${pillClass}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Question + Options Area */}
      <div className="grid grid-cols-1 gap-3 sm:gap-4 [@media(orientation:landscape)_and_(max-height:540px)]:grid-cols-2">
        {/* Question Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 [@media(orientation:landscape)_and_(max-height:540px)]:max-h-[calc(100dvh-210px)] [@media(orientation:landscape)_and_(max-height:540px)]:overflow-y-auto">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {creditLabel} • Q{currentQuestion.questionNumber}
            </span>

            {isQuestionEvaluated && (
              <>
                {!selectedOption ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <MinusCircle className="h-3.5 w-3.5" />
                    Unanswered
                  </span>
                ) : isSelectedCorrect ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Correct (+1)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                    <XCircle className="h-3.5 w-3.5" />
                    Incorrect
                  </span>
                )}
              </>
            )}
          </div>

          <RichQuestionText
            text={qText}
            codeSnippet={currentQuestion.codeSnippet}
            images={currentQuestion.images}
            questionImageUrl={currentQuestion.questionImageUrl}
          />

          {isQuestionEvaluated && revealedAnswerText && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <span className="font-semibold">Answer: </span>
              {revealedAnswerText}
            </div>
          )}

          {isQuestionEvaluated && revealedExplanation && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Explanation: </span>
              {revealedExplanation}
            </div>
          )}
        </section>

        {/* Options Card */}
        <section
          aria-label="Answer options"
          className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 [@media(orientation:landscape)_and_(max-height:540px)]:max-h-[calc(100dvh-210px)] [@media(orientation:landscape)_and_(max-height:540px)]:overflow-y-auto"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {isQuestionEvaluated
                ? 'Answer Feedback'
                : hasOptions
                  ? 'Select one option'
                  : 'No Options Available'}
            </span>
            {isCheckingThis && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking...
              </span>
            )}
          </div>

          {!hasOptions ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">This question has no selectable options</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800 sm:text-sm">
                  It cannot be answered through the multiple-choice controls and will be counted as unanswered (0 marks, no penalty). Use Next or Previous to continue.
                </p>
              </div>
            </div>
          ) : (
            options.map((optObj) => {
              const optKey = optObj.key || optObj.id;
              const isSelected = selectedOption === optKey;
              const isCorrect = acceptedSet.has(optKey);

              let cardClasses =
                'border-slate-200 bg-white text-slate-900 hover:border-indigo-300 hover:bg-slate-50';
              let badgeClasses = 'bg-slate-100 text-slate-700';
              let statusTag = null;

              if (isQuestionEvaluated) {
                if (isCorrect) {
                  cardClasses =
                    'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500/30';
                  badgeClasses = 'bg-emerald-600 text-white';
                  statusTag = (
                    <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isSelected ? 'Your Answer (Correct)' : 'Correct Answer'}
                    </span>
                  );
                } else if (isSelected && !isCorrect) {
                  cardClasses =
                    'border-red-500 bg-red-50 text-red-950 ring-1 ring-red-500/30';
                  badgeClasses = 'bg-red-600 text-white';
                  statusTag = (
                    <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                      <XCircle className="h-3.5 w-3.5" />
                      Your Answer (Wrong)
                    </span>
                  );
                }
              }

              return (
                <button
                  key={optKey}
                  type="button"
                  disabled={isQuestionEvaluated || isCheckingThis}
                  onClick={() => handleOptionClick(optKey)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[52px] w-full items-start gap-3 rounded-xl border p-3.5 text-left text-base transition disabled:cursor-default ${cardClasses}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${badgeClasses}`}
                  >
                    {optKey}
                  </span>
                  <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                    <span className="whitespace-pre-wrap break-words text-sm leading-relaxed sm:text-base">
                      {optObj.text || <em className="text-slate-400">No option text</em>}
                    </span>
                    {statusTag}
                  </div>
                </button>
              );
            })
          )}
        </section>
      </div>

      {/* Bottom Navigation Bar */}
      <div className="sticky bottom-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-md backdrop-blur sm:p-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={handlePrev}
            className="inline-flex min-h-[44px] min-w-[100px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Previous</span>
          </button>

          <span className="text-xs font-semibold text-slate-500 sm:text-sm">
            {safeIndex + 1} / {totalCount}
          </span>

          {safeIndex < totalCount - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[44px] min-w-[100px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : isReviewMode ? (
            <button
              type="button"
              onClick={onBackToResults}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <span>Finish Review</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit Test'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Submit Confirmation */}
      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Submit Test?"
        message={
          unansweredCount > 0
            ? `You have answered ${answeredCount} out of ${questions.length} questions (${unansweredCount} unanswered). Are you sure you want to submit?`
            : `You have answered all ${questions.length} questions. Submit your test to view your score and review answers?`
        }
        confirmLabel="Submit Test"
        variant="primary"
        onConfirm={() => {
          setConfirmSubmitOpen(false);
          onSubmitTest();
        }}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
