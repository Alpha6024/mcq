import { getAuthAccessToken } from '../lib/supabaseClient.js';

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
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  if (useAdminAuth) {
    const adminToken = getStoredAdminToken();
    if (adminToken) {
      headers.Authorization = `Bearer ${adminToken}`;
    }
  } else {
    const userToken = getAuthAccessToken();
    if (userToken) {
      headers.Authorization = `Bearer ${userToken}`;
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

// --- Supabase Auth & Profile APIs ---

export function fetchAuthConfigApi() {
  return requestJson('/auth/config');
}

export function checkRegistrationApi({ username, email, password }) {
  return requestJson('/auth/check-registration', {
    method: 'POST',
    body: JSON.stringify({ username, email, password }),
  });
}

export function syncAuthUserApi({ username = '' } = {}) {
  return requestJson('/auth/sync', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

export function fetchAuthMeApi() {
  return requestJson('/auth/me');
}

export function updateUsernameApi(username) {
  return requestJson('/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify({ username }),
  });
}

export function logoutAuthApi() {
  return requestJson('/auth/logout', {
    method: 'POST',
  });
}

// --- User Question Bank CRUD & Grok AI PDF Extraction APIs ---

export function fetchMyBanksApi() {
  return requestJson('/banks/mine');
}

export function createBankApi({
  displayName,
  collectionName = '',
  category = 'General',
  description = '',
  visibility = 'PUBLIC',
  importMethod = 'manual',
  questions = [],
}) {
  return requestJson('/banks', {
    method: 'POST',
    body: JSON.stringify({
      displayName,
      collectionName,
      category,
      description,
      visibility,
      importMethod,
      questions,
    }),
  });
}

export async function extractPdfWithGrokApi(
  file,
  { displayName = '', category = '', description = '' } = {},
  { onProgress = null } = {}
) {
  const formData = new FormData();
  formData.append('pdf', file);
  if (displayName) formData.append('displayName', displayName);
  if (category) formData.append('category', category);
  if (description) formData.append('description', description);

  if (typeof onProgress !== 'function') {
    return requestJson('/banks/extract-pdf', {
      method: 'POST',
      body: formData,
    });
  }

  const headers = {};
  const userToken = getAuthAccessToken();
  if (userToken) {
    headers.Authorization = `Bearer ${userToken}`;
  }

  const response = await fetch(`${API_BASE}/banks/extract-pdf?stream=1`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: formData,
  });

  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok || !contentType.includes('ndjson') || !response.body) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data?.error || `Request failed with status ${response.status}`);
      err.status = response.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let event = null;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }

      if (event.type === 'progress') {
        onProgress(event);
      } else if (event.type === 'result') {
        finalResult = event.data;
      } else if (event.type === 'error') {
        const err = new Error(event.error || 'PDF extraction failed.');
        err.status = event.status || 500;
        throw err;
      }
    }
  }

  if (buffer.trim()) {
    try {
      const tailEvent = JSON.parse(buffer.trim());
      if (tailEvent.type === 'result') finalResult = tailEvent.data;
      else if (tailEvent.type === 'error') {
        const err = new Error(tailEvent.error || 'PDF extraction failed.');
        err.status = tailEvent.status || 500;
        throw err;
      }
    } catch (tailErr) {
      if (tailErr?.status) throw tailErr;
    }
  }

  if (!finalResult) {
    throw new Error('Extraction stream ended before returning results.');
  }

  return finalResult;
}

export function fetchManageBankApi(collectionName) {
  return requestJson(`/banks/${encodeURIComponent(collectionName)}/manage`);
}

export function updateBankMetaApi(collectionName, updates) {
  return requestJson(`/banks/${encodeURIComponent(collectionName)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export function importIntoBankApi(collectionName, { questions, confirmAppend = false }) {
  return requestJson(`/banks/${encodeURIComponent(collectionName)}/import`, {
    method: 'POST',
    body: JSON.stringify({ questions, confirmAppend }),
  });
}

export function updateQuestionInBankApi(collectionName, questionId, payload) {
  return requestJson(
    `/banks/${encodeURIComponent(collectionName)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export function deleteQuestionInBankApi(collectionName, questionNumber, questionId = null) {
  const query = questionId ? `?id=${encodeURIComponent(questionId)}` : '';
  return requestJson(
    `/banks/${encodeURIComponent(collectionName)}/questions/${encodeURIComponent(questionNumber)}${query}`,
    { method: 'DELETE' }
  );
}

export function deleteBankApi(collectionName) {
  return requestJson(`/banks/${encodeURIComponent(collectionName)}`, {
    method: 'DELETE',
  });
}

// --- Test-Taker Profile & Session APIs (HttpOnly cookie fallback) ---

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

export async function adminGoogleLoginApi() {
  const data = await requestJson('/admin/google-login', {
    method: 'POST',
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

export function sendPresenceHeartbeatApi({ status = 'online', activity = 'Active' } = {}) {
  return requestJson('/auth/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ status, activity }),
  });
}

export function adminFetchAllBanksApi({ q = '', owner = '', visibility = 'ALL' } = {}) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (owner) params.set('owner', owner);
  if (visibility && visibility !== 'ALL') params.set('visibility', visibility);
  const qs = params.toString();
  return requestJson(`/admin/banks${qs ? `?${qs}` : ''}`, {}, { useAdminAuth: true });
}

export function adminFetchUsersApi() {
  return requestJson('/admin/users', {}, { useAdminAuth: true });
}

export function adminFetchUserDetailApi(userId) {
  return requestJson(
    `/admin/users/${encodeURIComponent(userId)}`,
    {},
    { useAdminAuth: true }
  );
}

export function adminDeleteUserApi(userId) {
  return requestJson(
    `/admin/users/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}

export function adminFetchPresenceApi() {
  return requestJson('/admin/presence', {}, { useAdminAuth: true });
}

export function adminFetchGrantsApi() {
  return requestJson('/admin/grants', {}, { useAdminAuth: true });
}

export function adminAddGrantApi({ email, validityType }) {
  return requestJson(
    '/admin/grants',
    {
      method: 'POST',
      body: JSON.stringify({ email, validityType }),
    },
    { useAdminAuth: true }
  );
}

export function adminDeleteGrantApi(id) {
  return requestJson(
    `/admin/grants/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}

export function adminDeleteHistoryAttemptApi(id) {
  return requestJson(
    `/admin/test-history/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}

export function adminClearAllHistoryApi() {
  return requestJson('/admin/test-history', { method: 'DELETE' }, { useAdminAuth: true });
}

export function fetchAnnouncementsApi() {
  return requestJson('/announcements');
}

export function adminFetchAnnouncementsApi() {
  return requestJson('/admin/announcements', {}, { useAdminAuth: true });
}

export function adminAddAnnouncementApi(file, { title = '', linkUrl = '' } = {}) {
  const formData = new FormData();
  formData.append('image', file);
  if (title) formData.append('title', title);
  if (linkUrl) formData.append('linkUrl', linkUrl);
  return requestJson(
    '/admin/announcements',
    {
      method: 'POST',
      body: formData,
    },
    { useAdminAuth: true }
  );
}

export function adminDeleteAnnouncementApi(id) {
  return requestJson(
    `/admin/announcements/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { useAdminAuth: true }
  );
}
