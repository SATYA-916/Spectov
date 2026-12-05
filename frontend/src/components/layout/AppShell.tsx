import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutGrid,
  TerminalSquare,
  BarChart3,
  History,
  Database,
  ShieldCheck,
  ScrollText,
  Settings,
  LogIn,
  Menu,
  X,
  CheckCircle2,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { onOfflineModeChange, probeBackendHealth } from '../../lib/api';
import { UserRole } from '../../types';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid },
  { to: '/studio', label: 'Intent Studio', icon: TerminalSquare },
  { to: '/results', label: 'Dynamic Results', icon: BarChart3 },
  { to: '/history', label: 'Workflow History', icon: History },
  { to: '/explorer', label: 'Data Explorer', icon: Database },
  { to: '/permissions', label: 'Permissions', icon: ShieldCheck },
  { to: '/audit', label: 'Audit Trail', icon: ScrollText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ROLES: UserRole[] = ['ANALYST', 'MANAGER', 'ADMIN'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, switchDemoRole, loginWithCredentials } = useAuth();
  const { toast, dismissToast } = useWorkspace();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [email, setEmail] = useState('analyst@nexus-demo.io');
  const [password, setPassword] = useState('NexusDemo!2026');
  const [loginError, setLoginError] = useState<string | null>(null);
  const location = useLocation();

  useEffect(() => {
    let wasOffline = false;
    const unsub = onOfflineModeChange((offline) => {
      setOfflineMode(offline);
      if (wasOffline && !offline) {
        queryClient.invalidateQueries();
      }
      wasOffline = offline;
    });
    return () => {
      unsub();
    };
  }, [queryClient]);

  // Periodically check backend health while in offline demo mode so app resyncs automatically when API returns
  useEffect(() => {
    if (!offlineMode) return;
    const timer = setInterval(async () => {
      const res = await probeBackendHealth();
      if (res.online) {
        queryClient.invalidateQueries();
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [offlineMode, queryClient]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  async function handleRoleSwitch(role: UserRole) {
    if (!user || user.role === role) return;
    setSwitchingRole(true);
    try {
      await switchDemoRole(role);
    } finally {
      setSwitchingRole(false);
    }
  }

  async function handleCredentialLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    try {
      await loginWithCredentials(email, password);
      setLoginModalOpen(false);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  return (
    <div className="min-h-screen flex bg-nexus-bg dark:bg-slate-950 text-nexus-text dark:text-slate-100">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-60 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-150 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <NavLink to="/" className="focus:outline-none">
            <BrandLogo />
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 rounded text-slate-500 hover:bg-slate-100"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="font-medium text-slate-700 dark:text-slate-300 truncate">
            {user?.workspaceName || 'Meridian Commerce India'}
          </div>
          <div className="mt-0.5 flex items-center justify-between">
            <span>Synthetic Demo Data</span>
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" title="System Ready" />
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              NEXUS — Your objective. Executed.
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Controlled Demo Role Switcher */}
            <div
              className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Demo role switcher"
            >
              <span className="hidden md:inline px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Demo Role:
              </span>
              {ROLES.map((role) => {
                const active = user?.role === role;
                return (
                  <button
                    key={role}
                    type="button"
                    disabled={switchingRole}
                    onClick={() => handleRoleSwitch(role)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              title="Sign in with demo credentials"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{user ? user.name : 'Sign In'}</span>
            </button>
          </div>
        </header>

        {/* Small non-blocking offline demo mode notice */}
        {offlineMode && (
          <div className="bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-1.5 flex items-center justify-center gap-2 text-[11px] font-medium text-amber-800 dark:text-amber-300">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline demo mode — running on local synthetic data and fallback engine.</span>
          </div>
        )}

        <main className="flex-1 px-4 lg:px-8 py-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Optional Credentials Sign-In Modal */}
      {loginModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-modal-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 id="login-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sign in to NEXUS
              </h2>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Use demo credentials or switch roles directly from the top bar.
            </p>

            <form onSubmit={handleCredentialLogin} className="mt-4 space-y-3">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {loginError && (
                <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded px-3 py-2">
                  {loginError}
                </div>
              )}

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded p-2.5 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">Preconfigured Demo Accounts</div>
                <div>Analyst: analyst@nexus-demo.io / NexusDemo!2026</div>
                <div>Manager: manager@nexus-demo.io / NexusDemo!2026</div>
                <div>Admin: admin@nexus-demo.io / NexusDemo!2026</div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                >
                  Sign In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Export & Action Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-indigo-600 shadow-lg border border-slate-700/60 text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-white shrink-0" />
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="ml-1 text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
