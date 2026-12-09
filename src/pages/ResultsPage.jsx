import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  RotateCcw,
  Home,
  Eye,
  AlertTriangle,
  PlayCircle,
  Loader2,
} from 'lucide-react';
import RichQuestionText from '../components/RichQuestionText.jsx';

export default function ResultsPage({
  attempt,
  evaluation,
  isStartingSubtest = false,
  onStartWrongSubtest,
  onReviewAll,
  onReviewWrong,
  onRetake,
  onBackToDashboard,
}) {
  if (!attempt || !evaluation) return null;

  const {
    totalQuestions,
    correctCount,
    wrongCount,
    unansweredCount,
    marks,
    maxMarks,
    percentage,
    evaluatedItems = [],
    wrongAndUnansweredItems = [],
  } = evaluation;

  const wrongOnlyCount = evaluatedItems.filter((item) => item.status === 'wrong').length;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Score Summary Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              {attempt.modeLabel}
            </span>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">Test Results</h1>
          </div>

          <div className="flex items-baseline gap-2 rounded-2xl bg-indigo-50 px-5 py-3">
            <span className="text-3xl font-extrabold text-indigo-700 sm:text-4xl">
              {percentage}%
            </span>
            <span className="text-sm font-semibold text-indigo-600">
              ({marks}/{maxMarks})
            </span>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <span className="text-xs font-medium text-slate-500">Total Questions</span>
            <p className="mt-1 text-xl font-bold text-slate-900">{totalQuestions}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5">
            <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Correct
            </span>
            <p className="mt-1 text-xl font-bold text-emerald-800">{correctCount}</p>
          </div>
          <div className="rounded-xl border border-red-100 bg-red-50/70 p-3.5">
            <span className="flex items-center gap-1 text-xs font-medium text-red-700">
              <XCircle className="h-3.5 w-3.5" />
              Wrong
            </span>
            <p className="mt-1 text-xl font-bold text-red-800">{wrongCount}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3.5">
            <span className="flex items-center gap-1 text-xs font-medium text-amber-700">
              <MinusCircle className="h-3.5 w-3.5" />
              Unanswered
            </span>
            <p className="mt-1 text-xl font-bold text-amber-800">{unansweredCount}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 sm:col-span-1">
            <span className="text-xs font-medium text-indigo-700">Final Marks</span>
            <p className="mt-1 text-xl font-bold text-indigo-900">
              {marks}/{maxMarks}
            </p>
          </div>
        </div>

        {/* Dedicated Wrong-Questions Subtest Callout */}
        {wrongOnlyCount > 0 && (
          <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-red-900 sm:text-base">
                Practice Wrong Questions Subtest
              </h2>
              <p className="mt-0.5 text-xs text-red-700 sm:text-sm">
                Start a focused subtest containing only the {wrongOnlyCount} question
                {wrongOnlyCount === 1 ? '' : 's'} you answered incorrectly.
              </p>
            </div>
            <button
              type="button"
              disabled={isStartingSubtest}
              onClick={onStartWrongSubtest}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-red-700 disabled:opacity-50"
            >
              {isStartingSubtest ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting...</span>
                </>
              ) : (
                <>
                  <PlayCircle className="h-4 w-4" />
                  <span>Start Wrong Questions Subtest ({wrongOnlyCount})</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={onReviewAll}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-4 w-4" />
            <span>Review All Questions</span>
          </button>

          <button
            type="button"
            disabled={wrongAndUnansweredItems.length === 0}
            onClick={onReviewWrong}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <AlertTriangle className="h-4 w-4" />
            <span>Review Wrong Questions</span>
          </button>

          <button
            type="button"
            onClick={onRetake}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Retake Test</span>
          </button>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Home className="h-4 w-4" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </section>

      {/* Wrong & Unanswered Questions Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Wrong & Unanswered Review ({wrongAndUnansweredItems.length})
          </h2>
        </div>

        {wrongAndUnansweredItems.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <p className="mt-2 text-base font-semibold text-emerald-900">
              Perfect score! No incorrect or unanswered questions.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {wrongAndUnansweredItems.map((item) => {
              const {
                question,
                index,
                selectedOption,
                correctAnswer,
                acceptedAnswers = [],
                answerText,
                status,
                isUnanswerable,
              } = item;

              const acceptedSet = new Set(
                acceptedAnswers.length > 0
                  ? acceptedAnswers
                  : correctAnswer
                    ? [correctAnswer]
                    : []
              );
              const options = question.options || [];

              return (
                <article
                  key={question.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                        Test Q{index + 1}
                      </span>
                      <span className="text-xs text-slate-500">
                        {question.creditName ||
                          question.collectionName ||
                          (question.creditId ? `Credit ${question.creditId}` : 'Bank')}{' '}
                        • Q{question.questionNumber}
                      </span>
                    </div>

                    {status === 'wrong' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Wrong Answer
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        <MinusCircle className="h-3.5 w-3.5" />
                        {isUnanswerable ? 'No Options (Unanswered)' : 'Unanswered'}
                      </span>
                    )}
                  </div>

                  <RichQuestionText
                    text={question.question}
                    codeSnippet={question.codeSnippet}
                    images={question.images}
                    questionImageUrl={question.questionImageUrl}
                  />

                  {options.length > 0 ? (
                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {options.map((opt) => {
                        const optKey = opt.key || opt.id;
                        const isUserChoice = selectedOption === optKey;
                        const isCorrect = acceptedSet.has(optKey);

                        let cls = 'border-slate-200 bg-slate-50/70 text-slate-800';
                        let badgeCls = 'bg-white text-slate-700 ring-1 ring-slate-300';
                        let label = null;

                        if (isCorrect) {
                          cls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                          badgeCls = 'bg-emerald-600 text-white';
                          label = (
                            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Correct Answer
                            </span>
                          );
                        } else if (isUserChoice) {
                          cls = 'border-red-500 bg-red-50 text-red-950';
                          badgeCls = 'bg-red-600 text-white';
                          label = (
                            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                              <XCircle className="h-3.5 w-3.5" />
                              Your Answer
                            </span>
                          );
                        }

                        return (
                          <div
                            key={optKey}
                            className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${cls}`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${badgeCls}`}
                            >
                              {optKey}
                            </span>
                            <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                              <span className="whitespace-pre-wrap break-words">{opt.text}</span>
                              {label}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">
                      This question had no selectable options in the question bank.
                      {answerText && (
                        <p className="mt-1 font-medium text-emerald-800">
                          Reference Answer: {answerText}
                        </p>
                      )}
                    </div>
                  )}

                  {question.explanation && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 sm:text-sm">
                      <strong className="text-slate-900">Explanation:</strong> {question.explanation}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs sm:text-sm">
                    <span className="text-slate-600">
                      Your Selected Answer:{' '}
                      <strong className={selectedOption ? 'text-red-700' : 'text-amber-700'}>
                        {selectedOption || 'Unanswered'}
                      </strong>
                    </span>
                    <span className="text-slate-600">
                      Correct Answer:{' '}
                      <strong className="text-emerald-700">
                        {acceptedSet.size > 0
                          ? Array.from(acceptedSet).join(', ')
                          : answerText || 'Not set in question bank'}
                      </strong>
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
