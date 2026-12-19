import {
  BookOpen,
  Database,
  PlayCircle,
  History,
  ShieldCheck,
  LogOut,
  ArrowLeft,
  FolderKanban,
  PlusCircle,
} from 'lucide-react';
import { VIEWS } from '../constants/credits.js';
import SoundSettingsControl from './SoundSettingsControl.jsx';

const NAV_ITEMS = [
  { id: VIEWS.DASHBOARD, label: 'Dashboard', icon: BookOpen },
  { id: VIEWS.MY_BANKS, label: 'My Banks', icon: FolderKanban },
  { id: VIEWS.CREATE_BANK, label: 'Create', icon: PlusCircle },
  { id: VIEWS.BANK, label: 'Question Bank', icon: Database },
  { id: VIEWS.TEST_CONFIG, label: 'Start Test', icon: PlayCircle },
  { id: VIEWS.HISTORY, label: 'History', icon: History },
];

export default function Navbar({
  activeView,
  onNavigate,
  isTestActive,
  isUserGate = false,
  isAdminMode = false,
  currentUser = null,
  onSignOut,
  onOpenAdmin,
  onExitAdminToUser,
  onAdminLogout,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={() => (isAdminMode ? onExitAdminToUser() : onNavigate(VIEWS.DASHBOARD))}
          disabled={isTestActive}
          className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-2 text-left transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-70"
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-xs ${
              isAdminMode ? 'bg-slate-900' : 'bg-indigo-600'
            }`}
          >
            {isAdminMode ? <ShieldCheck className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {isAdminMode ? 'Admin Dashboard' : 'MCQ Preparation'}
            </span>
            <span className="hidden text-xs text-slate-500 sm:block">
              {isAdminMode
                ? 'Manage Question Banks & Imports'
                : 'Universal MCQ Practice Platform'}
            </span>
          </div>
        </button>

        {isAdminMode ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExitAdminToUser}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">User Mode</span>
            </button>
            <button
              type="button"
              onClick={onAdminLogout}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 sm:text-sm"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        ) : isUserGate ? (
          <SoundSettingsControl compact />
        ) : (
          <>
            {/* Desktop & Tablet navigation */}
            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeView === item.id ||
                  (activeView === VIEWS.TEST_RUNNER && item.id === VIEWS.TEST_CONFIG) ||
                  (activeView === VIEWS.RESULTS && item.id === VIEWS.TEST_CONFIG);

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isTestActive && item.id !== VIEWS.TEST_CONFIG}
                    onClick={() => onNavigate(item.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Sound Controls, User Badge, Admin Entry & Logout */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {isTestActive && (
                <span className="hidden rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 sm:inline-block md:hidden">
                  Exam Active
                </span>
              )}
              <SoundSettingsControl compact={isTestActive} />
              {!isTestActive && currentUser?.role === 'ADMIN' && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  title="Open Admin Dashboard"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ShieldCheck className="h-4 w-4 text-slate-800" />
                  <span className="hidden sm:inline">Admin</span>
                </button>
              )}
              {!isTestActive && currentUser && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={`Sign out (${currentUser.username || currentUser.fullName})`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:border-red-200 hover:text-red-700"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Mobile bottom/compact strip navigation (hidden during active test, user gate, & admin mode) */}
      {!isTestActive && !isAdminMode && !isUserGate && (
        <nav
          aria-label="Mobile navigation"
          className="grid grid-cols-6 border-t border-slate-100 bg-white md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition ${
                  isActive
                    ? 'bg-indigo-50/70 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="max-w-full truncate">{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
