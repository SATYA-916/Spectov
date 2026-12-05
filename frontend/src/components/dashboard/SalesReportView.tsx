import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { ReportExportButtons } from '../shared/ReportExportButtons';
import { WorkflowExecution } from '../../types';
import { MetricCard } from '../shared/MetricCard';
import { DataTable, ColumnDef } from '../shared/DataTable';
import { formatINR, formatNumber } from '../../lib/format';

interface ContribProduct {
  sku: string;
  name: string;
  category: string;
  units: number;
  revenue: number;
}

export function SalesReportView({ workflow }: { workflow: WorkflowExecution }) {
  const stats = workflow.results?.statistics || {};
  const series = workflow.results?.salesSeries || [];
  const products = (workflow.results?.products || []) as unknown as ContribProduct[];
  const report = workflow.results?.report;

  const columns: ColumnDef<ContribProduct>[] = [
    { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
    { key: 'name', header: 'Product', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'category', header: 'Category', render: (r) => <span className="text-xs text-slate-500">{r.category}</span> },
    { key: 'units', header: 'Units', align: 'right', render: (r) => formatNumber(r.units) },
    { key: 'revenue', header: 'Contribution', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.revenue)}</span> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Dynamic Workspace • Sales Performance Report
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {report?.headline || workflow.workflowName}
          </h2>
        </div>
        <ReportExportButtons workflow={workflow} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Settled Revenue"
          value={formatINR(Number(stats.succeededAmount ?? 0))}
          hint={String(stats.periodLabel || 'Selected period')}
          tone="success"
        />
        <MetricCard
          label="Succeeded Payments"
          value={formatNumber(Number(stats.succeededCount ?? 0))}
          tone="accent"
        />
        <MetricCard label="Average Ticket" value={formatINR(Number(stats.averageTicket ?? 0))} />
        <MetricCard
          label="Failed Payment Volume"
          value={formatINR(Number(stats.failedAmount ?? 0))}
          tone="danger"
        />
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Daily Settled Revenue Trend
        </div>
        {series.length > 0 ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 5, right: 16, left: 8, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="#4F46E5"
                  fill="#EEF2FF"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-52 flex items-center justify-center text-xs text-slate-400">
            No settled transactions recorded in this calendar month.
          </div>
        )}
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
          Top Contributing Products
        </div>
        <DataTable columns={columns} rows={products} rowKey={(r) => r.sku} />
      </div>
    </div>
  );
}
