import { useEffect, useRef } from 'react';
import { sendPresenceHeartbeatApi } from '../api/client.js';
import { getAuthAccessToken } from '../lib/supabaseClient.js';

const HEARTBEAT_INTERVAL_MS = 25 * 1000;
const IDLE_THRESHOLD_MS = 60 * 1000;

/**
 * Periodically report user activity & presence to backend while authenticated.
 * Marks idle after inactivity and reports offline when closing/backgrounding tab.
 */
export function usePresenceHeartbeat(currentUser, activityLabel = 'Browsing MCQ Platform') {
  const lastInteractionRef = useRef(Date.now());
  const activityRef = useRef(activityLabel);

  useEffect(() => {
    activityRef.current = activityLabel;
    lastInteractionRef.current = Date.now();
  }, [activityLabel]);

  useEffect(() => {
    if (!currentUser?.userId) return undefined;

    const markInteracted = () => {
      lastInteractionRef.current = Date.now();
    };

    const sendHeartbeat = () => {
      if (!getAuthAccessToken()) return;
      const idleMs = Date.now() - lastInteractionRef.current;
      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const status = isHidden || idleMs > IDLE_THRESHOLD_MS ? 'idle' : 'online';
      sendPresenceHeartbeatApi({
        status,
        activity: status === 'idle' ? 'Idle' : activityRef.current,
      }).catch(() => {});
    };

    // Initial heartbeat immediately on sign-in or activity change
    sendHeartbeat();

    const intervalId = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, markInteracted, { passive: true }));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastInteractionRef.current = Date.now();
        sendHeartbeat();
      } else {
        sendHeartbeat();
      }
    };

    const handleUnload = () => {
      const token = getAuthAccessToken();
      if (!token) return;
      const rawOrigin = (import.meta.env.VITE_API_BASE_URL || '')
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/api$/, '');
      const apiBase = rawOrigin ? `${rawOrigin}/api` : '/api';
      try {
        fetch(`${apiBase}/auth/heartbeat`, {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: 'offline', activity: 'Offline' }),
        }).catch(() => {});
      } catch {
        // ignore keepalive failure
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      clearInterval(intervalId);
      events.forEach((evt) => window.removeEventListener(evt, markInteracted));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [currentUser?.userId]);
}
