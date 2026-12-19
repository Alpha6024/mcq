import { useState, useEffect } from 'react';
import { ShieldCheck, X, Loader2, ShieldAlert } from 'lucide-react';

export default function AdminLoginModal({
  open,
  currentUser = null,
  initialError = '',
  onVerifyCurrentGoogle,
  onStartGoogleOAuth,
  onClose,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setError(initialError || '');
      setIsSubmitting(false);
    }
  }, [open, initialError]);

  if (!open) return null;

  const isSignedInWithGoogle =
    currentUser?.authProvider === 'google' ||
    Boolean(currentUser?.email && /gmail\.com$/i.test(currentUser.email));

  const handleVerifyCurrent = async () => {
    setIsSubmitting(true);
    setError('');
    try {
      await onVerifyCurrentGoogle();
    } catch (err) {
      setError(err?.message || 'Google admin verification failed.');
      setIsSubmitting(false);
    }
  };

  const handleOAuth = async () => {
    setIsSubmitting(true);
    setError('');
    try {
      await onStartGoogleOAuth();
    } catch (err) {
      setError(err?.message || 'Could not start Google sign-in.');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h3 id="admin-login-title" className="text-base font-bold text-slate-900">
                Admin Access
              </h3>
              <p className="text-xs text-slate-500">Google Authentication Required</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login dialog"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            Sign in with an authorized Google account (default admin or delegated admin email) to open the Admin Dashboard.
          </p>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 sm:text-sm">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {isSignedInWithGoogle && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleVerifyCurrent}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span className="truncate">Continue as {currentUser.email}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleOAuth}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
            )}
            <span>
              {isSignedInWithGoogle ? 'Use Another Google Account' : 'Continue with Google'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
