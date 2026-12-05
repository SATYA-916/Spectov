import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { RoleCapabilities, UserRole } from '../types';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';

interface PermissionsResponse {
  currentRole: UserRole;
  roles: Record<UserRole, RoleCapabilities>;
  users: Array<{
    userId: string;
    name: string;
    email: string;
    role: UserRole;
    department: string;
    isDemoUser: boolean;
  }>;
}

export function PermissionsPage() {
  const { user, switchDemoRole } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['permissions-overview'],
    queryFn: () => apiRequest<PermissionsResponse>('/permissions'),
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      apiRequest(`/permissions/users/${encodeURIComponent(userId)}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['permissions-overview'] });
    },
  });

  if (isLoading || !data) {
    return <LoadingSpinner label="Loading RBAC capabilities..." />;
  }

  const currentRoleInfo = user ? data.roles[user.role] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Permissions Center
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          NEXUS checks your role before running any action, ensuring sensitive changes require the right approval.
        </p>
      </div>

      {/* Active Role Summary */}
      {user && currentRoleInfo && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Active Session Role: {user.role}
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {currentRoleInfo.label} ({user.name})
              </h2>
              <p className="text-xs text-slate-500 max-w-2xl">{currentRoleInfo.description}</p>
            </div>

            <div className="flex items-center gap-2">
              {(['ANALYST', 'MANAGER', 'ADMIN'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => switchDemoRole(r)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    user.role === r
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Use {r}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                Permitted Capabilities
              </div>
              <ul className="space-y-1.5">
                {currentRoleInfo.permissions.map((perm) => (
                  <li key={perm} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-mono">{perm}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-2">
                Restricted Capabilities
              </div>
              {currentRoleInfo.restricted.length === 0 ? (
                <p className="text-xs text-slate-500">No restrictions — Administrator holds full workspace governance.</p>
              ) : (
                <ul className="space-y-1.5">
                  {currentRoleInfo.restricted.map((perm) => (
                    <li key={perm} className="flex items-center gap-2 text-xs text-slate-500">
                      <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-mono">{perm}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Role Matrix */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(['ANALYST', 'MANAGER', 'ADMIN'] as UserRole[]).map((roleKey) => {
          const info = data.roles[roleKey];
          return (
            <div
              key={roleKey}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{info.label}</span>
                <StatusBadge status={roleKey} />
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">{info.description}</p>
            </div>
          );
        })}
      </section>

      {/* Workspace User Management (Live for ADMIN) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Workspace Accounts {user?.role !== 'ADMIN' && '(Switch to ADMIN to modify roles)'}
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.users.map((u) => (
            <div key={u.userId} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{u.name}</div>
                <div className="text-slate-500">
                  {u.email} • {u.department}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {user?.role === 'ADMIN' ? (
                  <select
                    aria-label={`Change role for ${u.name}`}
                    value={u.role}
                    disabled={roleMutation.isPending}
                    onChange={(e) => roleMutation.mutate({ userId: u.userId, role: e.target.value as UserRole })}
                    className="border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1 bg-white dark:bg-slate-800 text-xs"
                  >
                    <option value="ANALYST">ANALYST</option>
                    <option value="MANAGER">MANAGER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                ) : (
                  <StatusBadge status={u.role} />
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
