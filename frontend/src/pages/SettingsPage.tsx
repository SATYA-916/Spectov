import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Sun, Moon, Server, Cpu } from 'lucide-react';
import { apiRequest, probeBackendHealth } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { StatusBadge } from '../components/shared/StatusBadge';

export function SettingsPage() {
  const { user } = useAuth();
  const { darkMode, toggleDarkMode } = useWorkspace();
  const queryClient = useQueryClient();
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const { data: health } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => probeBackendHealth(),
  });

  async function handleResetDemo() {
    setResetting(true);
    setResetMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/workspace/reset-demo', { method: 'POST' });
      setResetMessage(res.message);
      queryClient.invalidateQueries();
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Reset requires ADMIN role.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            NEXUS runs its intent engine over synthetic demo data, with optional model assist when configured.
          </p>
        </div>
        <span className="inline-flex items-center text-[11px] font-medium px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
          Synthetic Demo Data
        </span>
      </div>

      {/* User & Workspace */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Operator Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="text-slate-500">Full Name</div>
            <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{user?.name || '—'}</div>
          </div>
          <div>
            <div className="text-slate-500">Email</div>
            <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{user?.email || '—'}</div>
          </div>
          <div>
            <div className="text-slate-500">Active Role</div>
            <div className="mt-0.5">{user ? <StatusBadge status={user.role} /> : '—'}</div>
          </div>
          <div>
            <div className="text-slate-500">Workspace</div>
            <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
              {user?.workspaceName || 'Meridian Commerce India'} • Synthetic Demo Data
            </div>
          </div>
        </div>
      </section>

      {/* Theme Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Interface Appearance</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Default editorial light theme or low-glare dark workspace mode.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleDarkMode}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{darkMode ? 'Switch to Light' : 'Switch to Dark'}</span>
        </button>
      </section>

      {/* Verified Runtime & Engine Status */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Workspace Runtime & Intent Engine
        </h2>
        {health ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="flex items-start gap-2.5">
              <Server className={`w-4 h-4 mt-0.5 ${health.online ? 'text-emerald-600' : 'text-amber-600'}`} />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {health.online
                    ? health.databaseMode === 'atlas'
                      ? 'Backend API & Atlas Store (Verified)'
                      : 'Backend API & Local Store (Verified)'
                    : 'Offline Demo Store (Local Fallback)'}
                </div>
                <div className="text-slate-500 mt-0.5">
                  {health.online
                    ? 'Verified via /api/health operating over synthetic demo data.'
                    : 'Backend API unreachable — operating over local synthetic demo data.'}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Cpu className="w-4 h-4 text-indigo-600 mt-0.5" />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {health.online && health.geminiConfigured
                    ? `Model Assist Configured (${health.model || 'gemini'})`
                    : 'Deterministic Intent Engine'}
                </div>
                <div className="text-slate-500 mt-0.5">
                  Runs the intent engine over synthetic demo data, with optional model assist when configured.
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">Checking workspace runtime status...</div>
        )}
      </section>

      {/* Demo Configuration */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Demo Data Configuration</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Restore the synthetic demo data (1,000 transactions, 200 orders incl. #1024, 100 products, 100 customers). Requires ADMIN role.
            </p>
          </div>
          <button
            type="button"
            disabled={resetting || user?.role !== 'ADMIN'}
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span>Reset Demo Dataset</span>
          </button>
        </div>
        {resetMessage && <div className="text-xs text-indigo-600">{resetMessage}</div>}
      </section>
    </div>
  );
}
