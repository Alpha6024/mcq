import { createClient } from '@supabase/supabase-js';

let supabaseInstance = null;
let initPromise = null;
let activeAccessToken = '';

const RAW_API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');
const API_BASE = RAW_API_ORIGIN ? `${RAW_API_ORIGIN}/api` : '/api';

export function setAuthAccessToken(token) {
  activeAccessToken = token || '';
}

export function getAuthAccessToken() {
  return activeAccessToken;
}

/**
 * Initialize singleton Supabase browser client.
 * Prefers VITE_SUPABASE_* when provided (e.g. Vercel build), and falls back to
 * safe public parameters from GET /api/auth/config (for local atlas-credentials.env).
 */
export async function getSupabaseClient() {
  if (supabaseInstance) return supabaseInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
    let anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

    if (!url || !anonKey) {
      const res = await fetch(`${API_BASE}/auth/config`, {
        credentials: 'include',
      });
      const cfg = await res.json().catch(() => ({}));
      if (!res.ok || !cfg?.supabaseUrl || !cfg?.supabaseAnonKey) {
        throw new Error(
          cfg?.error || 'Authentication configuration could not be loaded from server.'
        );
      }
      url = cfg.supabaseUrl;
      anonKey = cfg.supabaseAnonKey;
    }

    supabaseInstance = createClient(url, anonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });

    return supabaseInstance;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}
