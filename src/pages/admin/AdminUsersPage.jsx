import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Activity,
  Trash2,
  Eye,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Globe,
  Lock,
  ShieldCheck,
  KeyRound,
  Plus,
} from 'lucide-react';
import {
  adminFetchUsersApi,
  adminFetchUserDetailApi,
  adminDeleteUserApi,
  adminFetchPresenceApi,
  adminFetchGrantsApi,
  adminAddGrantApi,
  adminDeleteGrantApi,
} from '../../api/client.js';
import { formatDateTime } from '../../utils/formatters.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';

function StatusDot({ status }) {
  if (status === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        Online
      </span>
    );
  }
  if (status === 'idle') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Idle
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
      <span className="h-2 w-2 rounded-full bg-slate-400" />
      Offline
    </span>
  );
}

export default function AdminUsersPage({
  currentUserId = '',
  onUsersChanged,
  onAdminAuthExpired,
}) {
  const [users, setUsers] = useState([]);
  const [presence, setPresence] = useState({
    totalRegistered: 0,
    currentlyActive: 0,
    onlineCount: 0,
    idleCount: 0,
    offlineCount: 0,
    activeUsers: [],
    timestamp: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [inspectedDetail, setInspectedDetail] = useState(null);
  const [isLoadingInspect, setIsLoadingInspect] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Delegated Admin Email Grants (5h / 7d / permanent)
  const [grants, setGrants] = useState([]);
  const [grantEmail, setGrantEmail] = useState('');
  const [grantValidity, setGrantValidity] = useState('5h');
  const [isSavingGrant, setIsSavingGrant] = useState(false);
  const [revokeGrantTarget, setRevokeGrantTarget] = useState(null);

  const loadAll = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setIsLoading(true);
      try {
        const [usersRes, presenceRes, grantsRes] = await Promise.all([
          adminFetchUsersApi(),
          adminFetchPresenceApi(),
          adminFetchGrantsApi().catch(() => ({ grants: [] })),
        ]);
        setUsers(usersRes.users || []);
        setPresence(presenceRes);
        setGrants(grantsRes.grants || []);
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          onAdminAuthExpired?.();
          return;
        }
        if (!silent) setError(err?.message || 'Failed to load user monitoring data.');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [onAdminAuthExpired]
  );

  useEffect(() => {
    loadAll();
    // Auto-refresh live active users & presence every 5 seconds without manual reload
    const timer = setInterval(() => {
      loadAll({ silent: true });
    }, 5000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const handleInspectUser = async (userId) => {
    setIsLoadingInspect(true);
    setError('');
    try {
      const detail = await adminFetchUserDetailApi(userId);
      setInspectedDetail(detail);
    } catch (err) {
      setError(err?.message || 'Failed to inspect user details.');
    } finally {
      setIsLoadingInspect(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setIsDeleting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await adminDeleteUserApi(target.userId);
      setSuccessMsg(
        `Deleted user "${target.username}" (${res.deletedBanksCount || 0} owned question bank(s) removed).`
      );
      if (inspectedDetail?.user?.userId === target.userId) {
        setInspectedDetail(null);
      }
      await loadAll({ silent: true });
      await onUsersChanged?.();
    } catch (err) {
      setError(err?.message || 'Failed to delete user account.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddGrant = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!grantEmail.trim()) {
      setError('Enter an email address to grant admin access.');
      return;
    }
    setIsSavingGrant(true);
    try {
      const res = await adminAddGrantApi({
        email: grantEmail.trim(),
        validityType: grantValidity,
      });
      setGrantEmail('');
      setSuccessMsg(
        `Admin access granted to ${res.grant.email} (${
          res.grant.validityType === 'permanent'
            ? 'Permanent'
            : res.grant.validityType === '7d'
              ? '7 Days'
              : '5 Hours'
        }).`
      );
      await loadAll({ silent: true });
    } catch (err) {
      setError(err?.message || 'Failed to grant admin access.');
    } finally {
      setIsSavingGrant(false);
    }
  };

  const handleRevokeGrant = async () => {
    if (!revokeGrantTarget) return;
    const target = revokeGrantTarget;
    setRevokeGrantTarget(null);
    setError('');
    setSuccessMsg('');
    try {
      await adminDeleteGrantApi(target.id);
      setSuccessMsg(`Revoked admin access for ${target.email}.`);
      await loadAll({ silent: true });
    } catch (err) {
      setError(err?.message || 'Failed to revoke admin access.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Active User Monitoring Metrics */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
            <Users className="h-4 w-4 text-indigo-600" />
            Registered Users
          </span>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {presence.totalRegistered}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
          <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 sm:text-sm">
            <Activity className="h-4 w-4 text-emerald-600" />
            Currently Active
          </span>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {presence.currentlyActive}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Online Now
          </span>
          <p className="mt-1 text-2xl font-bold text-slate-900">{presence.onlineCount}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 sm:text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Idle / Away
          </span>
          <p className="mt-1 text-2xl font-bold text-slate-900">{presence.idleCount}</p>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Live Active Users Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Live Active Users
            </h2>
            <p className="text-xs text-slate-500">
              Updates automatically every 5 seconds. Users become offline after 5 minutes of inactivity.
            </p>
          </div>
          {presence.timestamp && (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
              Synced {formatDateTime(presence.timestamp)}
            </span>
          )}
        </div>

        {presence.activeUsers.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No users are currently active.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {presence.activeUsers.map((u) => (
              <div
                key={u.userId}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">@{u.username}</p>
                  <p className="truncate text-xs text-slate-600">{u.currentActivity}</p>
                  <p className="text-[11px] text-slate-400">
                    Last active: {formatDateTime(u.lastActiveAt)}
                  </p>
                </div>
                <StatusDot status={u.activityStatus} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Delegated Admin Email Access Grants */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
            <KeyRound className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Delegated Admin Access (By Email)
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Authorize specific user emails to access the Admin Dashboard for 5 hours, 7 days, or permanently. Revoke anytime.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddGrant} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="email"
            required
            value={grantEmail}
            onChange={(e) => setGrantEmail(e.target.value)}
            placeholder="user@example.com"
            className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={grantValidity}
            onChange={(e) => setGrantValidity(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="5h">5 Hours</option>
            <option value="7d">7 Days</option>
            <option value="permanent">Permanent</option>
          </select>
          <button
            type="submit"
            disabled={isSavingGrant}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSavingGrant ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>Grant Access</span>
          </button>
        </form>

        {grants.length > 0 && (
          <div className="mt-4 space-y-2">
            {grants.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900">{g.email}</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        g.isExpired
                          ? 'bg-red-50 text-red-700'
                          : g.validityType === 'permanent'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {g.isExpired
                        ? 'Expired'
                        : g.validityType === 'permanent'
                          ? 'Permanent'
                          : g.validityType === '7d'
                            ? '7 Days'
                            : '5 Hours'}
                    </span>
                    {g.expiresAt && (
                      <span>Expires: {formatDateTime(g.expiresAt)}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRevokeGrantTarget(g)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Access</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registered User Accounts Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <h2 className="text-base font-bold text-slate-900 sm:text-lg">
          Registered User Accounts ({users.length})
        </h2>

        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-500">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : users.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No registered users yet.</p>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4">Username</th>
                    <th className="py-2.5 pr-4">Email</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Banks</th>
                    <th className="py-2.5 pr-4">Presence</th>
                    <th className="py-2.5 pr-4">Joined</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const isSelf = u.userId === currentUserId;
                    return (
                      <tr key={u.userId} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          @{u.username}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{u.email}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                              u.role === 'ADMIN'
                                ? 'bg-slate-900 text-white'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {u.role === 'ADMIN' && <ShieldCheck className="h-3 w-3" />}
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-semibold text-slate-800">{u.bankCount}</td>
                        <td className="py-3 pr-4">
                          <StatusDot status={u.activityStatus} />
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleInspectUser(u.userId)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Inspect</span>
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting || isSelf}
                              onClick={() => setDeleteTarget(u)}
                              title={isSelf ? 'Cannot delete your active admin session' : 'Delete user'}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mt-4 space-y-3 md:hidden">
              {users.map((u) => {
                const isSelf = u.userId === currentUserId;
                return (
                  <article
                    key={u.userId}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">@{u.username}</p>
                        <p className="text-xs text-slate-600">{u.email}</p>
                      </div>
                      <StatusDot status={u.activityStatus} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-semibold text-slate-800">
                        {u.role}
                      </span>
                      <span>• {u.bankCount} banks</span>
                      <span>• {u.status}</span>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleInspectUser(u.userId)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting || isSelf}
                        onClick={() => setDeleteTarget(u)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Inspect User Modal */}
      {(inspectedDetail || isLoadingInspect) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                User Account Details
              </h3>
              <button
                type="button"
                onClick={() => setInspectedDetail(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isLoadingInspect ? (
              <div className="py-10 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
              </div>
            ) : (
              inspectedDetail && (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm space-y-1">
                    <p>
                      <strong>Username:</strong> @{inspectedDetail.user.username}
                    </p>
                    <p>
                      <strong>Email:</strong> {inspectedDetail.user.email}
                    </p>
                    <p>
                      <strong>Role:</strong> {inspectedDetail.user.role}
                    </p>
                    <p>
                      <strong>Provider:</strong> {inspectedDetail.user.authProvider}
                    </p>
                    <p>
                      <strong>Tests Taken:</strong> {inspectedDetail.user.attemptCount ?? 0}
                    </p>
                    <p>
                      <strong>Last Active:</strong>{' '}
                      {formatDateTime(inspectedDetail.user.lastActiveAt)}
                    </p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Question Banks Created ({inspectedDetail.banks?.length || 0})
                    </h4>
                    {!inspectedDetail.banks?.length ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No question banks created by this user.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {inspectedDetail.banks.map((b) => (
                          <li
                            key={b.collectionName}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">{b.displayName}</span>
                              <span className="ml-2 text-slate-500">
                                ({b.questionCount} Qs)
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {b.visibility === 'PRIVATE' ? (
                                <Lock className="h-3 w-3" />
                              ) : (
                                <Globe className="h-3 w-3" />
                              )}
                              {b.visibility}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete user "@${deleteTarget?.username || ''}"?`}
        message={`This will permanently remove ${deleteTarget?.email} and delete their ${deleteTarget?.bankCount || 0} created question bank(s). Test history records will remain intact.`}
        confirmLabel="Delete User"
        variant="danger"
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(revokeGrantTarget)}
        title="Revoke Admin Access?"
        message={`Remove delegated admin access for ${revokeGrantTarget?.email || ''}? Any active admin session for this email will end immediately.`}
        confirmLabel="Delete Admin Access"
        variant="danger"
        onConfirm={handleRevokeGrant}
        onCancel={() => setRevokeGrantTarget(null)}
      />
    </div>
  );
}
