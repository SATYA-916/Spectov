import { useMemo, useState } from 'react';
import { Truck, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { ReportExportButtons } from '../shared/ReportExportButtons';
import { WorkflowExecution } from '../../types';
import { MetricCard } from '../shared/MetricCard';
import { DataTable, ColumnDef } from '../shared/DataTable';
import { StatusBadge } from '../shared/StatusBadge';
import { formatINR, formatShortDate } from '../../lib/format';
import { useWorkspaceMutations } from '../../hooks/useWorkspaceMutations';

interface DelayedOrderRow {
  orderNumber: number;
  customerName: string;
  customerEmail: string;
  customerCompany: string;
  totalAmount: number;
  status: string;
  delayDays: number;
  delayReason?: string | null;
  expectedDeliveryAt: string;
}

export function DelayedOrdersView({ workflow }: { workflow: WorkflowExecution }) {
  const { busyKey, actionError, clearActionError, updateOrderStatus } = useWorkspaceMutations();
  const [updatedMap, setUpdatedMap] = useState<Record<number, Partial<DelayedOrderRow>>>({});
  const rawOrders = (workflow.results?.orders || []) as unknown as DelayedOrderRow[];
  const orders = useMemo(
    () => rawOrders.map((o) => (updatedMap[o.orderNumber] ? { ...o, ...updatedMap[o.orderNumber] } : o)),
    [rawOrders, updatedMap]
  );
  const stats = workflow.results?.statistics || {};

  const reasonChart = useMemo(() => {
    const map = new Map<string, number>();
    orders.forEach((o) => {
      const reason = o.delayReason || 'Carrier Delay';
      map.set(reason, (map.get(reason) || 0) + 1);
    });
    return Array.from(map.entries()).map(([reason, count]) => ({ reason, count }));
  }, [orders]);

  const atRiskRevenue = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const computedAvgDelay =
    orders.length > 0
      ? Number((orders.reduce((s, o) => s + Number(o.delayDays || 0), 0) / orders.length).toFixed(1))
      : 0;
  const avgDelayDays = Number(stats.avgDelayDays || computedAvgDelay);

  const columns: ColumnDef<DelayedOrderRow>[] = [
    {
      key: 'orderNumber',
      header: 'Order',
      render: (r) => <span className="font-mono text-xs font-semibold">#{r.orderNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900 dark:text-slate-100">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">{r.customerCompany}</div>
        </div>
      ),
    },
    {
      key: 'customerEmail',
      header: 'Contact',
      render: (r) => <span className="text-xs text-slate-500">{r.customerEmail}</span>,
    },
    {
      key: 'delayDays',
      header: 'Delay',
      align: 'right',
      render: (r) => <span className="font-semibold text-amber-700 dark:text-amber-400">{r.delayDays} days</span>,
    },
    {
      key: 'delayReason',
      header: 'Root Cause',
      render: (r) => <span className="text-xs">{r.delayReason || 'Pending update'}</span>,
    },
    {
      key: 'expectedDeliveryAt',
      header: 'Expected By',
      render: (r) => <span className="text-xs text-slate-500">{formatShortDate(r.expectedDeliveryAt)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'totalAmount',
      header: 'Order Value',
      align: 'right',
      render: (r) => <span className="font-medium">{formatINR(r.totalAmount)}</span>,
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (r) =>
        r.status === 'delayed' || r.status === 'processing' || r.status === 'shipped' ? (
          <div className="inline-flex items-center gap-1.5">
            {r.status !== 'shipped' && (
              <button
                type="button"
                disabled={busyKey === `order-status-${r.orderNumber}`}
                onClick={async (e) => {
                  e.stopPropagation();
                  const res = await updateOrderStatus(r.orderNumber, 'shipped');
                  if (res?.order) {
                    setUpdatedMap((prev) => ({
                      ...prev,
                      [r.orderNumber]: res.order as Partial<DelayedOrderRow>,
                    }));
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 hover:bg-slate-50 text-slate-700 disabled:opacity-50"
              >
                <Truck className="w-3 h-3" />
                <span>Ship</span>
              </button>
            )}
            <button
              type="button"
              disabled={busyKey === `order-status-${r.orderNumber}`}
              onClick={async (e) => {
                e.stopPropagation();
                const res = await updateOrderStatus(r.orderNumber, 'delivered');
                if (res?.order) {
                  setUpdatedMap((prev) => ({
                    ...prev,
                    [r.orderNumber]: res.order as Partial<DelayedOrderRow>,
                  }));
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Deliver</span>
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Dynamic Workspace • Order Fulfillment Exceptions
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {workflow.workflowName}
          </h2>
        </div>
        <ReportExportButtons workflow={workflow} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricCard label="Delayed Orders" value={orders.length} hint="Active SLA breaches" tone="warning" />
        <MetricCard
          label="Average Delay"
          value={`${avgDelayDays} days`}
          hint="Past committed delivery date"
        />
        <MetricCard label="Order Value Impacted" value={formatINR(atRiskRevenue)} tone="danger" />
      </div>

      {reasonChart.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Delay Causes Breakdown
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reasonChart} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="reason" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Delayed Orders" fill="#D97706" radius={[4, 4, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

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

      <DataTable columns={columns} rows={orders} rowKey={(r) => String(r.orderNumber)} />
    </div>
  );
}
