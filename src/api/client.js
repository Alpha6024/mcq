const RAW_API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');
const API_BASE = RAW_API_ORIGIN ? `${RAW_API_ORIGIN}/api` : '/api';

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export function fetchCreditsStats() {
  return requestJson('/credits/stats');
}

export function fetchQuestions(creditId = null) {
  const query = creditId ? `?creditId=${encodeURIComponent(creditId)}` : '';
  return requestJson(`/questions${query}`);
}

export function searchQuestions(q, creditId = null) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (creditId) params.set('creditId', String(creditId));
  return requestJson(`/questions/search?${params.toString()}`);
}

export function startTestApi({ mode, creditId = null, questionIds = null }) {
  return requestJson('/tests/start', {
    method: 'POST',
    body: JSON.stringify({ mode, creditId, questionIds }),
  });
}

export function checkAnswerApi({ questionId, selectedOption }) {
  return requestJson('/tests/check-answer', {
    method: 'POST',
    body: JSON.stringify({ questionId, selectedOption }),
  });
}

export function submitTestApi({ mode, creditId = null, questionIds, answers }) {
  return requestJson('/tests/submit', {
    method: 'POST',
    body: JSON.stringify({ mode, creditId, questionIds, answers }),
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
