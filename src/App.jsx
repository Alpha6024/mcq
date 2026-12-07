import { useState, useEffect, useCallback } from 'react';
import { VIEWS } from './constants/credits.js';
import {
  fetchCreditsStats,
  fetchTestHistory,
  fetchTestHistoryDetail,
  deleteTestHistoryAttempt,
  clearTestHistoryAttempts,
  startTestApi,
  checkAnswerApi,
  submitTestApi,
} from './api/client.js';
import { generateId } from './utils/formatters.js';
import { soundManager } from './utils/soundManager.js';
import Navbar from './components/Navbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import QuestionBankPage from './pages/QuestionBankPage.jsx';
import TestConfigPage from './pages/TestConfigPage.jsx';
import TestRunnerPage from './pages/TestRunnerPage.jsx';
import ResultsPage from './pages/ResultsPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';

export default function App() {
  const [creditStats, setCreditStats] = useState(null);
  const [testHistory, setTestHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [apiError, setApiError] = useState('');

  const [activeView, setActiveView] = useState(VIEWS.DASHBOARD);
  const [bankCreditFilter, setBankCreditFilter] = useState(null);
  const [testConfigPreset, setTestConfigPreset] = useState({
    mode: 'individual',
    credit: null,
  });

  const [isStartingTest, setIsStartingTest] = useState(false);
  const [startError, setStartError] = useState('');
  const [checkingQuestionId, setCheckingQuestionId] = useState(null);
  const [isSubmittingTest, setIsSubmittingTest] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [activeTest, setActiveTest] = useState(null);
  const [latestResult, setLatestResult] = useState(null);

  const loadInitialData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (silent) setIsRefreshing(true);
      setApiError('');
      const [stats, historyRes] = await Promise.all([
        fetchCreditsStats(),
        fetchTestHistory(),
      ]);
      setCreditStats(stats);
      setTestHistory(historyRes.history || []);
    } catch (err) {
      console.error('Failed to load from backend:', err);
      setApiError(
        err?.message || 'Unable to connect to the backend server / MongoDB Atlas.'
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const startTestSession = async ({ mode, creditId = null, questionIds = null }) => {
    setIsStartingTest(true);
    setStartError('');
    setApiError('');
    try {
      const normalizedMode =
        mode === 'mixed' ? 'mixed' : mode === 'subtest' ? 'subtest' : 'individual';
      const data = await startTestApi({
        mode: normalizedMode,
        creditId: normalizedMode === 'individual' ? Number(creditId) : null,
        questionIds: normalizedMode === 'subtest' ? questionIds : null,
      });

      setActiveTest({
        mode: data.mode,
        creditId: data.creditId,
        modeLabel: data.modeLabel,
        questions: data.questions || [],
        answers: {},
        evaluations: {},
        currentIndex: 0,
        isReviewMode: false,
        reviewFilter: 'all',
        reviewSessionId: '',
      });
      setLatestResult(null);
      setSubmitError('');
      setCheckingQuestionId(null);
      setActiveView(VIEWS.TEST_RUNNER);
      soundManager.play('start', { dedupeMs: 300 });
    } catch (err) {
      console.error('Failed to start test:', err);
      const msg = err?.message || 'Failed to start test.';
      setStartError(msg);
      setApiError(msg);
    } finally {
      setIsStartingTest(false);
    }
  };

  const handleSelectAnswer = async (questionId, optionKey) => {
    if (!activeTest || activeTest.isReviewMode) return;
    if (activeTest.evaluations?.[questionId] || checkingQuestionId === questionId) {
      return;
    }

    setCheckingQuestionId(questionId);
    setSubmitError('');
    try {
      const result = await checkAnswerApi({
        questionId,
        selectedOption: optionKey,
      });

      setActiveTest((prev) => {
        if (!prev || prev.isReviewMode) return prev;
        return {
          ...prev,
          answers: {
            ...prev.answers,
            [questionId]: result.selectedOption,
          },
          evaluations: {
            ...prev.evaluations,
            [questionId]: result,
          },
        };
      });

      soundManager.play(result.isCorrect ? 'correct' : 'wrong', { dedupeMs: 120 });
    } catch (err) {
      console.error('Failed to check answer:', err);
      setSubmitError(err?.message || 'Failed to evaluate selected option.');
    } finally {
      setCheckingQuestionId(null);
    }
  };

  const handleSubmitTest = async () => {
    if (!activeTest || isSubmittingTest) return;
    setIsSubmittingTest(true);
    setSubmitError('');
    try {
      const result = await submitTestApi({
        mode: activeTest.mode,
        creditId: activeTest.creditId,
        questionIds: activeTest.questions.map((q) => q.id),
        answers: activeTest.answers,
      });

      const { attempt, evaluation } = result;
      const evaluatedQuestions = (evaluation.evaluatedItems || []).map((item) => item.question);
      const evaluatedAnswers = {};
      for (const item of evaluation.evaluatedItems || []) {
        if (item.selectedOption) {
          evaluatedAnswers[item.question.id] = item.selectedOption;
        }
      }

      setLatestResult({
        attempt,
        evaluation,
        questions: evaluatedQuestions,
        answers: evaluatedAnswers,
      });
      setActiveView(VIEWS.RESULTS);
      soundManager.play('submit', { dedupeMs: 300 });

      fetchTestHistory()
        .then((res) => setTestHistory(res.history || []))
        .catch(() => {});
    } catch (err) {
      console.error('Failed to submit test:', err);
      setSubmitError(err?.message || 'Failed to submit test for evaluation.');
    } finally {
      setIsSubmittingTest(false);
    }
  };

  const handleViewPastAttempt = async (attemptId) => {
    try {
      setApiError('');
      const detail = await fetchTestHistoryDetail(attemptId);
      if (!detail?.evaluation) {
        setApiError('Detailed question snapshot is not available for this older attempt.');
        return;
      }

      const evaluatedQuestions = (detail.evaluation.evaluatedItems || []).map(
        (item) => item.question
      );
      const evaluatedAnswers = {};
      for (const item of detail.evaluation.evaluatedItems || []) {
        if (item.selectedOption) {
          evaluatedAnswers[item.question.id] = item.selectedOption;
        }
      }

      setLatestResult({
        attempt: detail.attempt,
        evaluation: detail.evaluation,
        questions: evaluatedQuestions,
        answers: evaluatedAnswers,
      });
      setActiveView(VIEWS.RESULTS);
    } catch (err) {
      setApiError(err?.message || 'Failed to load attempt details.');
    }
  };

  const handleEnterReview = (filter) => {
    if (!latestResult) return;
    setActiveTest({
      mode: latestResult.attempt.mode,
      creditId: latestResult.attempt.creditId,
      modeLabel: latestResult.attempt.modeLabel,
      questions: latestResult.questions,
      answers: latestResult.answers,
      evaluations: {},
      currentIndex: 0,
      isReviewMode: true,
      reviewFilter: filter,
      reviewSessionId: generateId('review'),
    });
    setActiveView(VIEWS.TEST_RUNNER);
  };

  const handleStartWrongSubtest = () => {
    if (!latestResult?.evaluation?.evaluatedItems) return;
    const wrongIds = latestResult.evaluation.evaluatedItems
      .filter((item) => item.status === 'wrong')
      .map((item) => item.question.id);

    if (wrongIds.length === 0) return;
    startTestSession({ mode: 'subtest', questionIds: wrongIds });
  };

  const handleRetake = (sourceAttempt) => {
    const mode = sourceAttempt?.mode || latestResult?.attempt?.mode || 'mixed';
    const creditId = sourceAttempt?.creditId ?? latestResult?.attempt?.creditId ?? 1;
    const questionIds =
      mode === 'subtest'
        ? sourceAttempt?.questionIds?.length
          ? sourceAttempt.questionIds
          : (latestResult?.questions || []).map((q) => q.id)
        : null;
    startTestSession({ mode, creditId, questionIds });
  };

  const handleNavigate = (view) => {
    if (view === VIEWS.TEST_CONFIG) {
      setTestConfigPreset({ mode: 'individual', credit: null });
      setStartError('');
    }
    if (view === VIEWS.BANK) {
      setBankCreditFilter(null);
    }
    setActiveView(view);
  };

  const isExamInProgress =
    activeView === VIEWS.TEST_RUNNER && activeTest && !activeTest.isReviewMode;
  const hasQuestions = (creditStats?.totalQuestions ?? 0) > 0;

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        isTestActive={Boolean(isExamInProgress)}
      />

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        {apiError && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <strong>Connection Error:</strong> {apiError}
          </div>
        )}

        {isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-600 shadow-xs">
              Connecting to MongoDB Atlas...
            </div>
          </div>
        ) : (
          <>
            {activeView === VIEWS.DASHBOARD && (
              <Dashboard
                creditStats={creditStats}
                testHistory={testHistory}
                isRefreshing={isRefreshing}
                onRefresh={() => loadInitialData({ silent: true })}
                onStartTest={(creditId) => {
                  setStartError('');
                  setTestConfigPreset({
                    mode: creditId ? 'individual' : 'mixed',
                    credit: creditId,
                  });
                  setActiveView(VIEWS.TEST_CONFIG);
                }}
                onManageBank={(creditId) => {
                  setBankCreditFilter(creditId);
                  setActiveView(VIEWS.BANK);
                }}
                onViewHistory={() => setActiveView(VIEWS.HISTORY)}
                onViewAttemptDetail={handleViewPastAttempt}
              />
            )}

            {activeView === VIEWS.BANK && (
              <QuestionBankPage
                creditStats={creditStats}
                initialCreditFilter={bankCreditFilter}
              />
            )}

            {activeView === VIEWS.TEST_CONFIG && (
              <TestConfigPage
                creditStats={creditStats}
                initialMode={testConfigPreset.mode}
                initialCredit={testConfigPreset.credit}
                isStarting={isStartingTest}
                startError={startError}
                onBeginTest={startTestSession}
              />
            )}

            {activeView === VIEWS.TEST_RUNNER && activeTest && (
              <TestRunnerPage
                modeLabel={activeTest.modeLabel}
                questions={activeTest.questions}
                answers={activeTest.answers}
                evaluations={activeTest.evaluations}
                checkingQuestionId={checkingQuestionId}
                currentIndex={activeTest.currentIndex}
                onSelectAnswer={handleSelectAnswer}
                onChangeIndex={(idx) =>
                  setActiveTest((prev) => (prev ? { ...prev, currentIndex: idx } : prev))
                }
                onSubmitTest={handleSubmitTest}
                isSubmitting={isSubmittingTest}
                submitError={submitError}
                isReviewMode={activeTest.isReviewMode}
                reviewFilter={activeTest.reviewFilter}
                reviewSessionId={activeTest.reviewSessionId}
                onBackToResults={() => {
                  soundManager.stopAll();
                  setActiveView(VIEWS.RESULTS);
                }}
              />
            )}

            {activeView === VIEWS.RESULTS && latestResult && (
              <ResultsPage
                attempt={latestResult.attempt}
                evaluation={latestResult.evaluation}
                isStartingSubtest={isStartingTest}
                onStartWrongSubtest={handleStartWrongSubtest}
                onReviewAll={() => handleEnterReview('all')}
                onReviewWrong={() => handleEnterReview('wrong')}
                onRetake={() => handleRetake(latestResult.attempt)}
                onBackToDashboard={() => {
                  soundManager.stopAll();
                  setActiveTest(null);
                  setActiveView(VIEWS.DASHBOARD);
                }}
              />
            )}

            {activeView === VIEWS.HISTORY && (
              <HistoryPage
                testHistory={testHistory}
                hasQuestions={hasQuestions}
                onViewAttempt={handleViewPastAttempt}
                onRetakeFromAttempt={(attempt) => handleRetake(attempt)}
                onDeleteAttempt={async (id) => {
                  await deleteTestHistoryAttempt(id);
                  const res = await fetchTestHistory();
                  setTestHistory(res.history || []);
                }}
                onClearHistory={async () => {
                  await clearTestHistoryAttempts();
                  setTestHistory([]);
                }}
                onStartNewTest={() => {
                  setStartError('');
                  setTestConfigPreset({ mode: 'individual', credit: null });
                  setActiveView(VIEWS.TEST_CONFIG);
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
