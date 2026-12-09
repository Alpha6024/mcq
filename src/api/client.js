const RAW_API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');
const API_BASE = RAW_API_ORIGIN ? `${RAW_API_ORIGIN}/api` : '/api';

const ADMIN_TOKEN_KEY = 'mcq_platform_admin_token';

export function getStoredAdminToken() {
  try {
    return typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(ADMIN_TOKEN_KEY) || ''
      : '';
  } catch {
    return '';
  }
}

export function setStoredAdminToken(token) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (token) {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
      } else {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

async function requestJson(path, options = {}, { useAdminAuth = false } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (useAdminAuth) {
    const token = getStoredAdminToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

// --- Test-Taker Profile & Session APIs (HttpOnly cookie) ---

export function fetchUserSessionApi() {
  return requestJson('/user/session');
}

export function createUserSessionApi(fullName) {
  return requestJson('/user/session', {
    method: 'POST',
    body: JSON.stringify({ fullName }),
  });
}

export function logoutUserSessionApi() {
  return requestJson('/user/logout', {
    method: 'POST',
  });
}

// --- Public / User APIs ---

export function fetchCredits() {
  return requestJson('/credits');
}

export function fetchCreditsStats() {
  return requestJson('/credits/stats');
}

export function fetchCreditQuestions(collectionName) {
  return requestJson(`/credits/${encodeURIComponent(collectionName)}/questions`);
}

export function searchQuestions(q, collectionName = null) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (collectionName) params.set('collectionName', collectionName);
  return requestJson(`/questions/search?${params.toString()}`);
}

export function startTestApi({
  mode,
  collectionName = null,
  collectionNames = null,
  items = null,
}) {
  return requestJson('/tests/start', {
    method: 'POST',
    body: JSON.stringify({ mode, collectionName, collectionNames, items }),
  });
}

export function checkAnswerApi({ collectionName, questionId, selectedOption }) {
  return requestJson('/tests/check-answer', {
    method: 'POST',
    body: JSON.stringify({ collectionName, questionId, selectedOption }),
  });
}

export function submitTestApi({
  mode,
  collectionName = null,
  collectionNames = null,
  items,
  answers,
}) {
  return requestJson('/tests/submit', {
    method: 'POST',
    body: JSON.stringify({ mode, collectionName, collectionNames, items, answers }),
  });
}

export function fetchTestHistory() {
  return requestJson('/test-history');
}

export function fetchTestHistoryDetail(id) {
  return requestJson(`/test-history/${encodeURIComponent(id)}`);
}

export function deleteTestHistoryAttempt(id) {
  return requestJson(`/test-history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function clearTestHistoryAttempts() {
  return requestJson('/test-history', {
    method: 'DELETE',
  });
}

// --- Protected Admin APIs ---

export async function adminLoginApi(password) {
  const data = await requestJson('/admin/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  if (data?.token) {
    setStoredAdminToken(data.token);
  }
  return data;
}

export async function adminLogoutApi() {
  try {
    return await requestJson(
      '/admin/logout',
      { method: 'POST' },
      { useAdminAuth: true }
    );
  } finally {
    setStoredAdminToken('');
  }
}

export function adminCheckSessionApi() {
  return requestJson('/admin/session', {}, { useAdminAuth: true });
}

export function adminCreateCreditApi({ displayName, collectionName, category, description }) {
  return requestJson(
    '/admin/credits',
    {
      method: 'POST',
      body: JSON.stringify({ displayName, collectionName, category, description }),
    },
    { useAdminAuth: true }
  );
}

export function adminDeleteCreditApi(collectionName) {
  return requestJson(
    `/admin/credits/${encodeURIComponent(collectionName)}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}

export function adminImportQuestionsApi(collectionName, { questions, confirmAppend = false }) {
  return requestJson(
    `/admin/credits/${encodeURIComponent(collectionName)}/import`,
    {
      method: 'POST',
      body: JSON.stringify({ questions, confirmAppend }),
    },
    { useAdminAuth: true }
  );
}

export function adminFetchCreditQuestionsApi(collectionName) {
  return requestJson(
    `/admin/credits/${encodeURIComponent(collectionName)}/questions`,
    {},
    { useAdminAuth: true }
  );
}

export function adminDeleteQuestionApi(collectionName, questionNumber, questionId = null) {
  const query = questionId ? `?id=${encodeURIComponent(questionId)}` : '';
  return requestJson(
    `/admin/credits/${encodeURIComponent(collectionName)}/questions/${encodeURIComponent(questionNumber)}${query}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}

export function adminFetchTestHistoryApi({ userName = '', credit = '', dateFrom = '', dateTo = '' } = {}) {
  const params = new URLSearchParams();
  if (userName) params.set('userName', userName);
  if (credit && credit !== 'all') params.set('credit', credit);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);
  const qs = params.toString();
  return requestJson(
    `/admin/test-history${qs ? `?${qs}` : ''}`,
    {},
    { useAdminAuth: true }
  );
}

export function adminFetchTestHistoryDetailApi(id) {
  return requestJson(
    `/admin/test-history/${encodeURIComponent(id)}`,
    {},
    { useAdminAuth: true }
  );
}
