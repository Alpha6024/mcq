import { Lock, UserRound } from 'lucide-react';

export default function Footer({
  currentUser,
  onSwitchUser,
  isAdminAuthenticated,
  onOpenAdmin,
}) {
  return (
    <footer className="mt-8 border-t border-slate-200 bg-white/60">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-3 text-xs text-slate-400 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span>Universal MCQ Practice Platform</span>
          {currentUser && (
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <UserRound className="h-3.5 w-3.5" />
              <span>{currentUser.username || currentUser.fullName}</span>
              <span aria-hidden="true">•</span>
              <button
                type="button"
                onClick={onSwitchUser}
                className="font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                Sign Out
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenAdmin}
          aria-label={isAdminAuthenticated ? 'Open Admin Dashboard' : 'Admin Login'}
          title={isAdminAuthenticated ? 'Admin Dashboard' : 'Admin Access'}
          className="inline-flex min-h-[36px] min-w-[36px] items-center gap-1 rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
        >
          <Lock className="h-3.5 w-3.5" />
          <span className="sr-only sm:not-sr-only sm:text-[11px]">
            {isAdminAuthenticated ? 'Admin' : ''}
          </span>
        </button>
      </div>
    </footer>
  );
}
