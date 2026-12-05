import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Activity, CheckCircle2, Clock } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { WorkspaceOverviewData } from '../types';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { IntentCommandBar } from '../components/intent/IntentCommandBar';
import { MetricCard } from '../components/shared/MetricCard';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { formatINR, formatNumber, formatDateTime, getTimeGreeting } from '../lib/format';

const SUGGESTED_OBJECTIVES = [
  "Investigate today's failed payments and generate a report showing the main failure reasons.",
  'Compare the three highest-revenue products.',
  'Generate a sales report for November.',
  'Show me late shipments.',
  'Refund order #1024.',
];

export function OverviewPage() {
  const { user } = useAuth();
  const { runObjective, isRunning, activeWorkflow, setActiveWorkflow } = useWorkspace();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['workspace-overview'],
    queryFn: () => apiRequest<WorkspaceOverviewData>('/workspace/overview'),
  });

  async function handleRunObjective(instruction: string) {
    const wf = await runObjective(instruction, true);
    if (wf) {
      navigate('/studio');
    }
  }

  async function handleOpenWorkflow(workflowId: string) {
    const res = await apiRequest<{ workflow: Parameters<typeof setActiveWorkflow>[0] }>(
      `/workflows/${encodeURIComponent(workflowId)}`
    );
    if (res.workflow) {
      setActiveWorkflow(res.workflow);
      navigate('/results');
    }
  }

  const greeting = getTimeGreeting();
  const firstName = user?.name?.split(' ')[0] || 'there';

  return (
    <div className="space-y-6">
      {/* Hero / Command Surface */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 lg:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            WebIntentOS • Goal-Driven Workspace
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              Synthetic Demo Data
            </span>
            {data?.aiEngine && (
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    data.aiEngine.geminiConfigured ? 'bg-emerald-500' : 'bg-indigo-500'
                  }`}
                />
                <span>{data.aiEngine.modeLabel}</span>
              </div>
            )}
          </div>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {greeting}, {firstName}. What would you like to accomplish today?
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
          Tell NEXUS what you want to get done—no hunting through menus, filters, or exports. It checks your permissions, updates the workspace directly, and keeps a clear trail of every action.
        </p>

        <div className="mt-5">
          <IntentCommandBar
            onSubmit={handleRunObjective}
            isLoading={isRunning}
            suggestedPrompts={SUGGESTED_OBJECTIVES}
          />
        </div>
      </section>

      {/* Current Execution Banner if an active workflow exists */}
      {activeWorkflow && (
        <section className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Activity className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                Latest Workflow: {activeWorkflow.workflowName}
              </div>
              <div className="text-xs text-slate-500 truncate">{activeWorkflow.assistantMessage}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={activeWorkflow.status} />
            <button
              type="button"
              onClick={() => navigate('/studio')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
            >
              <span>Inspect in Studio</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Live Operational Metrics */}
      {isLoading ? (
        <LoadingSpinner label="Loading workspace metrics..." />
      ) : data ? (
        <>
          <section aria-label="Key operational statistics">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricCard
                label="Today's Failed Payments"
                value={formatNumber(data.statistics.todayFailedCount)}
                hint={`${formatINR(data.statistics.todayFailedAmount)} unsettled today`}
                tone="danger"
              />
              <MetricCard
                label="Gross Settled Revenue"
                value={formatINR(data.statistics.grossSettledRevenue)}
                hint="Calculated from workspace transactions"
                tone="success"
              />
              <MetricCard
                label="Delayed Shipments"
                value={formatNumber(data.statistics.delayedOrderCount)}
                hint={`Across ${formatNumber(data.statistics.totalOrders)} total orders`}
                tone="warning"
              />
              <MetricCard
                label="Active Catalog & Accounts"
                value={`${formatNumber(data.statistics.totalProducts)} / ${formatNumber(
                  data.statistics.totalCustomers
                )}`}
                hint="Products / B2B & SMB Customers"
              />
            </div>
          </section>

          {/* Recent Workflows & Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Workflows */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Recent Workflows
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/history')}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentWorkflows.map((wf) => (
                  <button
                    key={wf.workflowId}
                    type="button"
                    onClick={() => handleOpenWorkflow(wf.workflowId)}
                    className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                        {wf.workflowName}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">"{wf.instruction}"</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={wf.status} />
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Recent Business Activity */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Recent Business Activity
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/explorer')}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  Data Explorer
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivity.map((tx) => (
                  <div key={tx.transactionId} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {tx.status === 'succeeded' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.customerName} <span className="font-mono text-xs text-slate-400">#{tx.orderNumber}</span>
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {tx.failureReason || `${tx.paymentMethod} • ${formatDateTime(tx.createdAt)}`}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[13px] font-medium tabular-nums">{formatINR(tx.amount)}</div>
                      <StatusBadge status={tx.status} className="mt-0.5" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
