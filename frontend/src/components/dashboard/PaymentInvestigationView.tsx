import { useMemo, useState } from 'react';
import { RefreshCw, ShieldAlert, X } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { ReportExportButtons } from '../shared/ReportExportButtons';
import { WorkflowExecution } from '../../types';
import { MetricCard } from '../shared/MetricCard';
import { DataTable, ColumnDef } from '../shared/DataTable';
import { StatusBadge } from '../shared/StatusBadge';
import { formatINR, formatDateTime } from '../../lib/format';
import { useWorkspaceMutations } from '../../hooks/useWorkspaceMutations';

interface TxRow {
  transactionId: string;
  orderNumber: number;
  customerName: string;
  amount: number;
  paymentMethod: string;
  gateway: string;
  status: string;
  failureReason?: string | null;
  createdAt: string;
}

export function PaymentInvestigationView({ workflow }: { workflow: WorkflowExecution }) {
  const [reasonFilter, setReasonFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [retriedMap, setRetriedMap] = useState<Record<string, TxRow>>({});
  const { busyKey, actionError, clearActionError, retryTransaction } = useWorkspaceMutations();

  const rawTxs = (workflow.results?.transactions || []) as unknown as TxRow[];
  const txs = useMemo(
    () => rawTxs.map((t) => (retriedMap[t.transactionId] ? { ...t, ...retriedMap[t.transactionId] } : t)),
    [rawTxs, retriedMap]
  );
  const groups = workflow.results?.groupedTransactions || [];
  const stats = workflow.results?.statistics || {};
  const report = workflow.results?.report;
  const hourlyTrend = (stats.hourlyTrend as Array<{ time: string; failed: number; succeeded: number }>) || [];

  const reasons = useMemo(() => {
    const set = new Set<string>();
    txs.forEach((t) => {
      if (t.failureReason) set.add(t.failureReason);
    });
    return Array.from(set);
  }, [txs]);

  const methods = useMemo(() => {
    const set = new Set<string>();
    txs.forEach((t) => {
      if (t.paymentMethod) set.add(t.paymentMethod);
    });
    return Array.from(set);
  }, [txs]);

  const filteredTxs = useMemo(() => {
    return txs.filter((t) => {
      if (reasonFilter !== 'all' && t.failureReason !== reasonFilter) return false;
      if (methodFilter !== 'all' && t.paymentMethod !== methodFilter) return false;
      return true;
    });
  }, [txs, reasonFilter, methodFilter]);

  const columns: ColumnDef<TxRow>[] = [
    {
      key: 'transactionId',
      header: 'Transaction',
      render: (r) => <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">{r.transactionId}</span>,
    },
    {
      key: 'orderNumber',
      header: 'Order',
      render: (r) => <span className="font-mono text-xs">#{r.orderNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (r) => <span className="font-medium">{r.customerName}</span>,
    },
    {
      key: 'paymentMethod',
      header: 'Method / Gateway',
      render: (r) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {r.paymentMethod} • {r.gateway}
        </span>
      ),
    },
    {
      key: 'failureReason',
      header: 'Failure Reason',
      render: (r) => <span className="text-xs text-rose-700 dark:text-rose-300">{r.failureReason || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (r) => <span className="font-medium">{formatINR(r.amount)}</span>,
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (r) =>
        r.status === 'failed' ? (
          <button
            type="button"
            disabled={busyKey === `retry-${r.transactionId}`}
            onClick={async (e) => {
              e.stopPropagation();
              const res = await retryTransaction(r.transactionId);
              if (res?.transaction) {
                setRetriedMap((prev) => ({
                  ...prev,
                  [r.transactionId]: res.transaction as unknown as TxRow,
                }));
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Dynamic Workspace • Payment Investigation
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {report?.headline || workflow.workflowName}
          </h2>
        </div>
        <ReportExportButtons workflow={workflow} />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Failed Transactions"
          value={Number(stats.failedCount ?? txs.length)}
          hint={`Scope: ${String(stats.periodLabel || 'Filtered')}`}
          tone="danger"
        />
        <MetricCard
          label="Failed Payment Volume"
          value={formatINR(Number(stats.failedAmount ?? stats.totalAmount ?? 0))}
          hint="Unsettled revenue at risk"
          tone="default"
        />
        <MetricCard
          label="Window Failure Rate"
          value={`${Number(stats.failureRatePct ?? 0)}%`}
          hint={`Out of ${Number(stats.totalTransactionsInWindow ?? txs.length)} total tx`}
          tone="warning"
        />
        <MetricCard
          label="Average Ticket Size"
          value={formatINR(Number(stats.averageTicket ?? 0))}
          hint="Across matching transactions"
          tone="accent"
        />
      </div>

      {/* Investigation Summary */}
      {report && Array.isArray(report.highlights) && report.highlights.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Investigation Summary
          </div>
          <ul className="space-y-1.5 text-[13px] text-slate-700 dark:text-slate-300">
            {report.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Failures by Root Cause
          </div>
          {groups.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={groups} layout="vertical" margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="key"
                    width={150}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    formatter={(value: number, _name, item) => [
                      `${value} failures (${formatINR(item?.payload?.totalAmount)})`,
                      'Count',
                    ]}
                  />
                  <Bar dataKey="count" fill="#4F46E5" radius={[0, 4, 4, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              No grouped failure categories for this filter.
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Hourly Failure Volume Trend
          </div>
          {hourlyTrend.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourlyTrend} margin={{ left: 0, right: 12, top: 5, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="failed"
                    name="Failed Tx"
                    stroke="#E11D48"
                    fill="#FFE4E6"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              Insufficient time-series points to plot trend.
            </div>
          )}
        </div>
      </div>

      {/* Filters + Records Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Matching Transaction Records ({filteredTxs.length})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by failure reason"
              value={reasonFilter}
              onChange={(e) => setReasonFilter(e.target.value)}
              className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
            >
              <option value="all">All Failure Reasons</option>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by payment method"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
            >
              <option value="all">All Payment Methods</option>
              {methods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {actionError && (
          <div className="flex items-center justify-between gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button type="button" onClick={clearActionError} className="text-rose-500 hover:text-rose-700" aria-label="Dismiss error">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <DataTable columns={columns} rows={filteredTxs.slice(0, 50)} rowKey={(r) => r.transactionId} />
      </div>
    </div>
  );
}
