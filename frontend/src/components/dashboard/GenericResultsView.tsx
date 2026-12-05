import { useState } from 'react';
import { RefreshCw, PackagePlus, Truck, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { WorkflowExecution } from '../../types';
import { DataTable, ColumnDef } from '../shared/DataTable';
import { StatusBadge } from '../shared/StatusBadge';
import { formatINR, formatNumber, formatShortDate } from '../../lib/format';
import { useWorkspaceMutations } from '../../hooks/useWorkspaceMutations';

export function GenericResultsView({ workflow }: { workflow: WorkflowExecution }) {
  const { busyKey, actionError, clearActionError, updateOrderStatus, retryTransaction, restockProduct } =
    useWorkspaceMutations();
  const [patchedOrders, setPatchedOrders] = useState<Record<number, Record<string, unknown>>>({});
  const [patchedTxs, setPatchedTxs] = useState<Record<string, Record<string, unknown>>>({});
  const [patchedProducts, setPatchedProducts] = useState<Record<string, Record<string, unknown>>>({});

  const orders = ((workflow.results?.orders || []) as Array<Record<string, unknown>>).map((o) =>
    patchedOrders[Number(o.orderNumber)] ? { ...o, ...patchedOrders[Number(o.orderNumber)] } : o
  );
  const transactions = ((workflow.results?.transactions || []) as Array<Record<string, unknown>>).map((t) =>
    patchedTxs[String(t.transactionId)] ? { ...t, ...patchedTxs[String(t.transactionId)] } : t
  );
  const products = ((workflow.results?.products || []) as Array<Record<string, unknown>>).map((p) =>
    patchedProducts[String(p.sku)] ? { ...p, ...patchedProducts[String(p.sku)] } : p
  );
  const customers = (workflow.results?.customers || []) as Array<Record<string, unknown>>;

  const errorBanner = actionError ? (
    <div className="mb-3 flex items-center justify-between gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>{actionError}</span>
      </div>
      <button type="button" onClick={clearActionError} className="text-rose-500 hover:text-rose-700" aria-label="Dismiss error">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  ) : null;

  if (products.length > 0) {
    const cols: ColumnDef<Record<string, unknown>>[] = [
      { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono text-xs">{String(r.sku)}</span> },
      { key: 'name', header: 'Product', render: (r) => <span className="font-medium">{String(r.name)}</span> },
      { key: 'category', header: 'Category', render: (r) => <span className="text-xs text-slate-500">{String(r.category)}</span> },
      {
        key: 'stockQuantity',
        header: 'In Stock',
        align: 'right',
        render: (r) => <span className="font-mono text-xs font-semibold">{formatNumber(Number(r.stockQuantity ?? 0))}</span>,
      },
      { key: 'unitPrice', header: 'Unit Price', align: 'right', render: (r) => formatINR(Number(r.unitPrice || 0)) },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={String(r.status || 'active')} /> },
      {
        key: 'actions',
        header: 'Action',
        align: 'right',
        render: (r) => {
          const sku = String(r.sku);
          return (
            <button
              type="button"
              disabled={busyKey === `restock-${sku}`}
              onClick={async (e) => {
                e.stopPropagation();
                const res = await restockProduct(sku, 25);
                if (res?.product) {
                  setPatchedProducts((prev) => ({ ...prev, [sku]: res.product }));
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <PackagePlus className="w-3 h-3" />
              <span>Restock +25</span>
            </button>
          );
        },
      },
    ];
    return (
      <div>
        {errorBanner}
        <DataTable columns={cols} rows={products} rowKey={(r) => String(r.sku)} />
      </div>
    );
  }

  if (transactions.length > 0) {
    const cols: ColumnDef<Record<string, unknown>>[] = [
      { key: 'transactionId', header: 'Transaction', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.transactionId)}</span> },
      { key: 'orderNumber', header: 'Order', render: (r) => <span className="font-mono text-xs">#{String(r.orderNumber)}</span> },
      { key: 'customerName', header: 'Customer', render: (r) => <span className="font-medium">{String(r.customerName)}</span> },
      { key: 'gateway', header: 'Method / Gateway', render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{String(r.paymentMethod)} • {String(r.gateway)}</span> },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={String(r.status)} /> },
      { key: 'amount', header: 'Amount', align: 'right', render: (r) => formatINR(Number(r.amount)) },
      {
        key: 'actions',
        header: 'Action',
        align: 'right',
        render: (r) => {
          const txId = String(r.transactionId);
          if (r.status !== 'failed') return <span className="text-[11px] text-slate-400">—</span>;
          return (
            <button
              type="button"
              disabled={busyKey === `retry-${txId}`}
              onClick={async (e) => {
                e.stopPropagation();
                const res = await retryTransaction(txId);
                if (res?.transaction) {
                  setPatchedTxs((prev) => ({ ...prev, [txId]: res.transaction }));
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          );
        },
      },
    ];
    return (
      <div>
        {errorBanner}
        <DataTable columns={cols} rows={transactions} rowKey={(r) => String(r.transactionId)} />
      </div>
    );
  }

  if (customers.length > 0) {
    const cols: ColumnDef<Record<string, unknown>>[] = [
      { key: 'customerId', header: 'ID', render: (r) => <span className="font-mono text-xs">{String(r.customerId)}</span> },
      { key: 'name', header: 'Customer', render: (r) => <span className="font-medium">{String(r.name)}</span> },
      { key: 'company', header: 'Company', render: (r) => String(r.company) },
      { key: 'segment', header: 'Segment', render: (r) => <StatusBadge status={String(r.segment)} /> },
      { key: 'city', header: 'City', render: (r) => String(r.city) },
      { key: 'totalOrders', header: 'Orders', align: 'right', render: (r) => String(r.totalOrders) },
      { key: 'lifetimeValue', header: 'Lifetime Value', align: 'right', render: (r) => formatINR(Number(r.lifetimeValue)) },
    ];
    return <DataTable columns={cols} rows={customers} rowKey={(r) => String(r.customerId)} />;
  }

  if (orders.length > 0) {
    const cols: ColumnDef<Record<string, unknown>>[] = [
      { key: 'orderNumber', header: 'Order', render: (r) => <span className="font-mono text-xs font-semibold">#{String(r.orderNumber)}</span> },
      { key: 'customerName', header: 'Customer', render: (r) => <span className="font-medium">{String(r.customerName)}</span> },
      { key: 'customerCompany', header: 'Company', render: (r) => String(r.customerCompany) },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={String(r.status)} /> },
      { key: 'orderedAt', header: 'Ordered', render: (r) => formatShortDate(String(r.orderedAt)) },
      { key: 'totalAmount', header: 'Total', align: 'right', render: (r) => formatINR(Number(r.totalAmount)) },
      {
        key: 'actions',
        header: 'Quick Action',
        align: 'right',
        render: (r) => {
          const num = Number(r.orderNumber);
          const st = String(r.status);
          if (st === 'refunded' || st === 'delivered' || st === 'cancelled') {
            return <span className="text-[11px] text-slate-400">—</span>;
          }
          return (
            <div className="inline-flex items-center gap-1.5">
              {st !== 'shipped' && (
                <button
                  type="button"
                  disabled={busyKey === `order-status-${num}`}
                  onClick={async (e) => {
                    e.stopPropagation();
                    const res = await updateOrderStatus(num, 'shipped');
                    if (res?.order) setPatchedOrders((prev) => ({ ...prev, [num]: res.order }));
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 hover:bg-slate-50 text-slate-700 disabled:opacity-50"
                >
                  <Truck className="w-3 h-3" />
                  <span>Ship</span>
                </button>
              )}
              <button
                type="button"
                disabled={busyKey === `order-status-${num}`}
                onClick={async (e) => {
                  e.stopPropagation();
                  const res = await updateOrderStatus(num, 'delivered');
                  if (res?.order) setPatchedOrders((prev) => ({ ...prev, [num]: res.order }));
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Deliver</span>
              </button>
            </div>
          );
        },
      },
    ];
    return (
      <div>
        {errorBanner}
        <DataTable columns={cols} rows={orders} rowKey={(r) => String(r.orderNumber)} />
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 text-sm text-slate-600 dark:text-slate-300">
      {workflow.summary || workflow.assistantMessage}
    </div>
  );
}
