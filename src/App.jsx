import { useState, useEffect, useCallback } from 'react';
import { VIEWS } from './constants/credits.js';
import {
  fetchAuthMeApi,
  logoutAuthApi,
  fetchAnnouncementsApi,
  fetchCreditsStats,
  fetchTestHistory,
  fetchTestHistoryDetail,
  deleteTestHistoryAttempt,
  clearTestHistoryAttempts,
  startTestApi,
  checkAnswerApi,
  submitTestApi,
  adminGoogleLoginApi,
  adminLogoutApi,
  adminCheckSessionApi,
  getStoredAdminToken,
  setStoredAdminToken,
} from './api/client.js';
import { getSupabaseClient, setAuthAccessToken } from './lib/supabaseClient.js';
import { usePresenceHeartbeat } from './hooks/usePresenceHeartbeat.js';
import { generateId } from './utils/formatters.js';
import { soundManager } from './utils/soundManager.js';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import AdminLoginModal from './components/AdminLoginModal.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MyBanksPage from './pages/MyBanksPage.jsx';
import CreateQuestionBankPage from './pages/CreateQuestionBankPage.jsx';
import QuestionBankPage from './pages/QuestionBankPage.jsx';
import TestConfigPage from './pages/TestConfigPage.jsx';
import TestRunnerPage from './pages/TestRunnerPage.jsx';
import ResultsPage from './pages/ResultsPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [creditStats, setCreditStats] = useState(null);
  const [testHistory, setTestHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [apiError, setApiError] = useState('');

  const [activeView, setActiveView] = useState(VIEWS.DASHBOARD);
  const [bankCollectionFilter, setBankCollectionFilter] = useState(null);
  const [testConfigPreset, setTestConfigPreset] = useState({
    mode: 'individual',
    collectionName: null,
  });

  // Admin state (verified against backend via Google OAuth)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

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

      let activeUser = null;
      try {
        const supabase = await getSupabaseClient();
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token || '';
        if (token) {
          setAuthAccessToken(token);
          const meRes = await fetchAuthMeApi();
          if (meRes?.authenticated && meRes.user) {
            activeUser = meRes.user;
          }
        } else {
          setAuthAccessToken('');
        }
      } catch (authErr) {
        console.warn('Auth bootstrap check:', authErr?.message || authErr);
        setAuthAccessToken('');
      }

      const [stats, annRes] = await Promise.all([
        fetchCreditsStats(),
        fetchAnnouncementsApi().catch(() => ({ announcements: [] })),
      ]);
      setCreditStats(stats);
      setAnnouncements(annRes?.announcements || []);

      if (activeUser) {
        setCurrentUser(activeUser);
        const historyRes = await fetchTestHistory();
        setTestHistory(historyRes.history || []);

        // Handle return from Google OAuth triggered specifically for Admin login
        const params = new URLSearchParams(window.location.search);
        if (params.get('adminAuth') === '1') {
          window.history.replaceState({}, '', window.location.pathname);
          try {
            await adminGoogleLoginApi();
            setIsAdminAuthenticated(true);
            setAdminLoginOpen(false);
            setAdminLoginError('');
            setActiveView(VIEWS.ADMIN);
          } catch (adminErr) {
            setAdminLoginError(
              adminErr?.message || 'This Google account is not authorized for Admin access.'
            );
            setAdminLoginOpen(true);
          }
        }
      } else {
        setCurrentUser(null);
        setTestHistory([]);
      }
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

    let subscription = null;
    getSupabaseClient()
      .then((supabase) => {
        const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
          const token = session?.access_token || '';
          setAuthAccessToken(token);

          if (event === 'SIGNED_IN' && token) {
            try {
              const meRes = await fetchAuthMeApi();
              if (meRes?.authenticated && meRes.user) {
                setCurrentUser(meRes.user);
                const [stats, historyRes] = await Promise.all([
                  fetchCreditsStats(),
                  fetchTestHistory(),
                ]);
                setCreditStats(stats);
                setTestHistory(historyRes.history || []);
              }
            } catch {
              // handled by login flow
            }
          } else if (event === 'SIGNED_OUT') {
            setCurrentUser(null);
            setTestHistory([]);
            setIsAdminAuthenticated(false);
            setActiveView(VIEWS.DASHBOARD);
          }
        });
        subscription = data?.subscription || null;
      })
      .catch(() => {});

    if (getStoredAdminToken()) {
      adminCheckSessionApi()
        .then(() => setIsAdminAuthenticated(true))
        .catch(() => {
          setStoredAdminToken('');
          setIsAdminAuthenticated(false);
        });
    }

    return () => {
      subscription?.unsubscribe?.();
    };
  }, [loadInitialData]);

  const handleAuthSuccess = async (user) => {
    setCurrentUser(user);
    setActiveTest(null);
    setLatestResult(null);
    setActiveView(VIEWS.DASHBOARD);

    try {
      const [stats, historyRes] = await Promise.all([
        fetchCreditsStats(),
        fetchTestHistory(),
      ]);
      setCreditStats(stats);
      setTestHistory(historyRes.history || []);
    } catch {
      setTestHistory([]);
    }
  };

  const handleSwitchUser = async () => {
    try {
      await logoutAuthApi();
    } catch {
      // ignore network errors on logout
    }
    try {
      const supabase = await getSupabaseClient();
      await supabase.auth.signOut();
    } catch {
      // ignore signout errors
    }
    setAuthAccessToken('');
    setStoredAdminToken('');
    soundManager.stopAll();
    setCurrentUser(null);
    setIsAdminAuthenticated(false);
    setTestHistory([]);
    setActiveTest(null);
    setLatestResult(null);
    setActiveView(VIEWS.DASHBOARD);
  };

  const handleUserSessionExpired = () => {
    setCurrentUser(null);
    setTestHistory([]);
    setActiveTest(null);
    setLatestResult(null);
    setActiveView(VIEWS.DASHBOARD);
  };

  const startTestSession = async ({
    mode,
    collectionName = null,
    collectionNames = null,
    items = null,
  }) => {
    setIsStartingTest(true);
    setStartError('');
    setApiError('');
    try {
      const normalizedMode =
        mode === 'mixed' ? 'mixed' : mode === 'subtest' ? 'subtest' : 'individual';
      const data = await startTestApi({
        mode: normalizedMode,
        collectionName: normalizedMode === 'individual' ? collectionName : null,
        collectionNames: normalizedMode === 'mixed' ? collectionNames : null,
        items: normalizedMode === 'subtest' ? items : null,
      });

      setActiveTest({
        mode: data.mode,
        collectionName: data.collectionName || null,
        collectionNames: data.collectionNames || [],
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

  const handleSelectAnswer = async (questionObj, optionKey) => {
    if (!activeTest || activeTest.isReviewMode || !questionObj) return;
    const questionId = questionObj.id;
    const collectionName = questionObj.collectionName || activeTest.collectionName;

    if (activeTest.evaluations?.[questionId] || checkingQuestionId === questionId) {
      return;
    }

    setCheckingQuestionId(questionId);
    setSubmitError('');
    try {
      const result = await checkAnswerApi({
        collectionName,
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
      const items = activeTest.questions.map((q) => ({
        collectionName: q.collectionName || activeTest.collectionName,
        questionId: q.id,
      }));

      const result = await submitTestApi({
        mode: activeTest.mode,
        collectionName: activeTest.collectionName,
        collectionNames: activeTest.collectionNames,
        items,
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
      if (err?.status === 401) {
        handleUserSessionExpired();
        return;
      }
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
      if (err?.status === 401) {
        handleUserSessionExpired();
        return;
      }
      setApiError(err?.message || 'Failed to load attempt details.');
    }
  };

  const handleEnterReview = (filter) => {
    if (!latestResult) return;
    setActiveTest({
      mode: latestResult.attempt.mode,
      collectionName: latestResult.attempt.collectionName,
      collectionNames: latestResult.attempt.collectionNames || [],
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
    const wrongItems = latestResult.evaluation.evaluatedItems
      .filter((item) => item.status === 'wrong')
      .map((item) => ({
        collectionName:
          item.question.collectionName ||
          (item.question.creditId ? `credit_${item.question.creditId}` : ''),
        questionId: item.question.id,
      }))
      .filter((item) => item.collectionName && item.questionId);

    if (wrongItems.length === 0) return;
    startTestSession({ mode: 'subtest', items: wrongItems });
  };

  const handleRetake = (sourceAttempt) => {
    const mode = sourceAttempt?.mode || latestResult?.attempt?.mode || 'mixed';
    const collectionName =
      sourceAttempt?.collectionName ||
      latestResult?.attempt?.collectionName ||
      (sourceAttempt?.creditId ? `credit_${sourceAttempt.creditId}` : null);
    const collectionNames =
      sourceAttempt?.collectionNames || latestResult?.attempt?.collectionNames || null;

    let items = null;
    if (mode === 'subtest') {
      if (sourceAttempt?.items?.length) {
        items = sourceAttempt.items;
      } else if (latestResult?.questions?.length) {
        items = latestResult.questions.map((q) => ({
          collectionName: q.collectionName || (q.creditId ? `credit_${q.creditId}` : ''),
          questionId: q.id,
        }));
      }
    }

    startTestSession({ mode, collectionName, collectionNames, items });
  };

  const handleNavigate = (view) => {
    if (view === VIEWS.TEST_CONFIG) {
      setTestConfigPreset({ mode: 'individual', collectionName: null });
      setStartError('');
    }
    if (view === VIEWS.BANK) {
      setBankCollectionFilter(null);
    }
    setActiveView(view);
  };

  const handleOpenAdminEntry = async () => {
    setAdminLoginError('');
    if (isAdminAuthenticated) {
      try {
        await adminCheckSessionApi();
        setActiveView(VIEWS.ADMIN);
        return;
      } catch {
        setStoredAdminToken('');
        setIsAdminAuthenticated(false);
      }
    }
    setAdminLoginOpen(true);
  };

  const handleVerifyCurrentGoogleAdmin = async () => {
    await adminGoogleLoginApi();
    setIsAdminAuthenticated(true);
    setAdminLoginOpen(false);
    setAdminLoginError('');
    setActiveView(VIEWS.ADMIN);
  };

  const handleStartGoogleAdminOAuth = async () => {
    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}?adminAuth=1`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
  };

  const handleAdminLogout = async () => {
    await adminLogoutApi().catch(() => {});
    setIsAdminAuthenticated(false);
    setActiveView(VIEWS.DASHBOARD);
  };

  const handleAdminAuthExpired = () => {
    setStoredAdminToken('');
    setIsAdminAuthenticated(false);
    setActiveView(VIEWS.DASHBOARD);
    setAdminLoginOpen(true);
  };

  const isAdminView = activeView === VIEWS.ADMIN && isAdminAuthenticated;
  const isUserGate = !isAdminView && !currentUser;
  const isExamInProgress =
    !isAdminView &&
    !isUserGate &&
    activeView === VIEWS.TEST_RUNNER &&
    activeTest &&
    !activeTest.isReviewMode;
  const hasQuestions = (creditStats?.totalQuestions ?? 0) > 0;

  const currentActivityLabel = isAdminView
    ? 'Admin Dashboard'
    : activeView === VIEWS.TEST_RUNNER && !activeTest?.isReviewMode
      ? 'Practicing MCQ test'
      : activeView === VIEWS.CREATE_BANK
        ? 'Creating question bank'
        : activeView === VIEWS.MY_BANKS
          ? 'Managing personal banks'
          : activeView === VIEWS.RESULTS
            ? 'Reviewing test results'
            : activeView === VIEWS.HISTORY
              ? 'Viewing test history'
              : activeView === VIEWS.BANK
                ? 'Browsing question banks'
                : 'Browsing dashboard';

  usePresenceHeartbeat(currentUser, currentActivityLabel);

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        isTestActive={Boolean(isExamInProgress)}
        isUserGate={isUserGate}
        isAdminMode={isAdminView}
        currentUser={currentUser}
        onSignOut={handleSwitchUser}
        onOpenAdmin={handleOpenAdminEntry}
        onExitAdminToUser={() => setActiveView(VIEWS.DASHBOARD)}
        onAdminLogout={handleAdminLogout}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-6 sm:py-6">
        {apiError && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <strong>Connection Error:</strong> {apiError}
          </div>
        )}

        {isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-600 shadow-xs">
              Loading question banks...
            </div>
          </div>
        ) : (
          <>
            {isAdminView && (
              <AdminDashboardPage
                currentUser={currentUser}
                creditStats={creditStats}
                onRefreshStats={() => loadInitialData({ silent: true })}
                onAdminAuthExpired={handleAdminAuthExpired}
                onLogout={handleAdminLogout}
              />
            )}

            {isUserGate && (
              <AuthPage onAuthSuccess={handleAuthSuccess} />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.DASHBOARD && (
              <Dashboard
                announcements={announcements}
                creditStats={creditStats}
                testHistory={testHistory}
                isRefreshing={isRefreshing}
                onRefresh={() => loadInitialData({ silent: true })}
                onStartTest={(collectionName) => {
                  setStartError('');
                  setTestConfigPreset({
                    mode: collectionName ? 'individual' : 'mixed',
                    collectionName,
                  });
                  setActiveView(VIEWS.TEST_CONFIG);
                }}
                onManageBank={(collectionName) => {
                  setBankCollectionFilter(collectionName);
                  setActiveView(VIEWS.BANK);
                }}
                onCreateBank={() => setActiveView(VIEWS.CREATE_BANK)}
                onOpenMyBanks={() => setActiveView(VIEWS.MY_BANKS)}
                onViewHistory={() => setActiveView(VIEWS.HISTORY)}
                onViewAttemptDetail={handleViewPastAttempt}
              />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.MY_BANKS && (
              <MyBanksPage
                currentUser={currentUser}
                onCreateNewBank={() => setActiveView(VIEWS.CREATE_BANK)}
                onStartBankTest={(collectionName) => {
                  setStartError('');
                  setTestConfigPreset({ mode: 'individual', collectionName });
                  setActiveView(VIEWS.TEST_CONFIG);
                }}
                onBanksChanged={() => loadInitialData({ silent: true })}
                onAuthExpired={handleUserSessionExpired}
              />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.CREATE_BANK && (
              <CreateQuestionBankPage
                ownedBanks={(creditStats?.credits || []).filter((c) => c.isOwner)}
                isAdminMode={false}
                onCreatedSuccess={async () => {
                  await loadInitialData({ silent: true });
                }}
                onAuthExpired={handleUserSessionExpired}
              />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.BANK && (
              <QuestionBankPage
                creditStats={creditStats}
                initialCreditFilter={bankCollectionFilter}
              />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.TEST_CONFIG && (
              <TestConfigPage
                creditStats={creditStats}
                initialMode={testConfigPreset.mode}
                initialCollection={testConfigPreset.collectionName}
                isStarting={isStartingTest}
                startError={startError}
                onBeginTest={startTestSession}
              />
            )}

            {!isAdminView && !isUserGate && activeView === VIEWS.TEST_RUNNER && activeTest && (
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

            {!isAdminView && !isUserGate && activeView === VIEWS.RESULTS && latestResult && (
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

            {!isAdminView && !isUserGate && activeView === VIEWS.HISTORY && (
              <HistoryPage
                currentUser={currentUser}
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
                  setTestConfigPreset({ mode: 'individual', collectionName: null });
                  setActiveView(VIEWS.TEST_CONFIG);
                }}
              />
            )}
          </>
        )}
      </main>

      {!isExamInProgress && !isAdminView && (
        <Footer
          currentUser={currentUser}
          onSwitchUser={handleSwitchUser}
          isAdminAuthenticated={isAdminAuthenticated}
          onOpenAdmin={handleOpenAdminEntry}
        />
      )}

      <AdminLoginModal
        open={adminLoginOpen}
        currentUser={currentUser}
        initialError={adminLoginError}
        onVerifyCurrentGoogle={handleVerifyCurrentGoogleAdmin}
        onStartGoogleOAuth={handleStartGoogleAdminOAuth}
        onClose={() => {
          setAdminLoginOpen(false);
          setAdminLoginError('');
        }}
      />
    </div>
  );
}
