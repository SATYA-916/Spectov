import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { ReportExportButtons } from '../shared/ReportExportButtons';
import { WorkflowExecution } from '../../types';
import { MetricCard } from '../shared/MetricCard';
import { DataTable, ColumnDef } from '../shared/DataTable';
import { formatINR, formatNumber } from '../../lib/format';

interface ProductRow {
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  totalSold: number;
  totalRevenue: number;
  grossMarginPct?: number;
  rating: number;
}

export function ProductComparisonView({ workflow }: { workflow: WorkflowExecution }) {
  const products = (workflow.results?.products || []) as unknown as ProductRow[];
  const totalRev = products.reduce((s, p) => s + Number(p.totalRevenue || 0), 0);
  const totalUnits = products.reduce((s, p) => s + Number(p.totalSold || 0), 0);
  const avgMargin =
    products.length > 0
      ? (products.reduce((s, p) => s + Number(p.grossMarginPct || 38), 0) / products.length).toFixed(1)
      : '0';

  const columns: ColumnDef<ProductRow>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: (r) => <span className="font-mono text-xs">{r.sku}</span>,
    },
    {
      key: 'name',
      header: 'Product',
      render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.name}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <span className="text-xs text-slate-500">{r.category}</span>,
    },
    {
      key: 'unitPrice',
      header: 'Unit Price',
      align: 'right',
      render: (r) => formatINR(r.unitPrice),
    },
    {
      key: 'totalSold',
      header: 'Units Sold',
      align: 'right',
      render: (r) => formatNumber(r.totalSold),
    },
    {
      key: 'grossMarginPct',
      header: 'Margin',
      align: 'right',
      render: (r) => <span>{r.grossMarginPct ?? 38}%</span>,
    },
    {
      key: 'totalRevenue',
      header: 'Gross Revenue',
      align: 'right',
      render: (r) => <span className="font-semibold text-indigo-700 dark:text-indigo-400">{formatINR(r.totalRevenue)}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Dynamic Workspace • Product Analytics
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {workflow.workflowName}
          </h2>
        </div>
        <ReportExportButtons workflow={workflow} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard label="Compared Products" value={products.length} hint="Ranked by gross revenue" tone="accent" />
        <MetricCard label="Combined Revenue" value={formatINR(totalRev)} hint="Across selected leaders" tone="success" />
        <MetricCard label="Total Units Sold" value={formatNumber(totalUnits)} hint="Fulfilled order volume" />
        <MetricCard label="Avg Gross Margin" value={`${avgMargin}%`} hint="Unit economics health" />
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Revenue vs. Sales Volume Comparison
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={products} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis
                yAxisId="rev"
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
              />
              <YAxis yAxisId="units" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip
                formatter={(val: number, name: string) =>
                  name === 'Revenue' ? formatINR(val) : `${val} units`
                }
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="rev" dataKey="totalRevenue" name="Revenue" fill="#4F46E5" radius={[4, 4, 0, 0]} barSize={32} />
              <Bar yAxisId="units" dataKey="totalSold" name="Units Sold" fill="#94A3B8" radius={[4, 4, 0, 0]} barSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <DataTable columns={columns} rows={products} rowKey={(r) => r.sku} />
    </div>
  );
}
