import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  X,
  Plus,
  RefreshCw,
  Truck,
  CheckCircle2,
  RotateCcw,
  PackagePlus,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { DataTable, ColumnDef } from '../components/shared/DataTable';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { formatINR, formatNumber, formatDateTime, formatShortDate } from '../lib/format';
import { useWorkspaceMutations } from '../hooks/useWorkspaceMutations';

type TabKey = 'transactions' | 'orders' | 'products' | 'customers';

interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function DataExplorerPage() {
  const [tab, setTab] = useState<TabKey>('transactions');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedRecord, setSelectedRecord] = useState<Record<string, unknown> | null>(null);
  const [showCreateOrder, setShowCreateOrder] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newQuantity, setNewQuantity] = useState(2);
  const [newPaymentMethod, setNewPaymentMethod] = useState('UPI');

  const {
    busyKey,
    actionError,
    clearActionError,
    createOrder,
    updateOrderStatus,
    refundOrder,
    retryTransaction,
    restockProduct,
  } = useWorkspaceMutations();

  function handleTabChange(next: TabKey) {
    setTab(next);
    setPage(1);
    setStatusFilter('all');
    setSearch('');
    setSortBy('');
    setSelectedRecord(null);
    clearActionError();
  }

  function handleSelectRecord(record: Record<string, unknown>) {
    clearActionError();
    setSelectedRecord(record);
  }

  const { data: customerPicker } = useQuery({
    queryKey: ['data-explorer', 'picker-customers'],
    queryFn: () => apiRequest<PaginatedResponse<Record<string, unknown>>>('/data/customers?limit=100'),
    enabled: showCreateOrder,
  });

  const { data: productPicker } = useQuery({
    queryKey: ['data-explorer', 'picker-products'],
    queryFn: () => apiRequest<PaginatedResponse<Record<string, unknown>>>('/data/products?limit=100'),
    enabled: showCreateOrder,
  });

  const customerOptions = customerPicker?.items || [];
  const productOptions = productPicker?.items || [];
  const selectedCustomerId = newCustomerId || String(customerOptions[0]?.customerId || '');
  const selectedProductSku = newSku || String(productOptions[0]?.sku || '');
  const selectedProductObj = productOptions.find((p) => String(p.sku) === selectedProductSku);
  const estimatedOrderTotal = Number(selectedProductObj?.unitPrice || 0) * Math.max(1, newQuantity);

  function handleSort(key: string) {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
    setPage(1);
  }

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: '15',
    ...(search ? { search } : {}),
    ...(statusFilter !== 'all'
      ? tab === 'products'
        ? { category: statusFilter }
        : tab === 'customers'
          ? { segment: statusFilter }
          : { status: statusFilter }
      : {}),
    ...(sortBy ? { sortBy, sortDir } : {}),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['data-explorer', tab, page, search, statusFilter, sortBy, sortDir],
    queryFn: () => apiRequest<PaginatedResponse<Record<string, unknown>>>(`/data/${tab}?${queryParams.toString()}`),
  });

  const txCols: ColumnDef<Record<string, unknown>>[] = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      sortable: true,
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="font-mono text-xs font-medium">{String(r.transactionId)}</span>,
    },
    {
      key: 'orderNumber',
      header: 'Order #',
      sortable: true,
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="font-mono text-xs">#{String(r.orderNumber)}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <span className="font-medium block max-w-[140px] truncate" title={String(r.customerName || '')}>
          {String(r.customerName)}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <span className="text-xs block max-w-[105px] truncate" title={String(r.paymentMethod || '')}>
          {String(r.paymentMethod)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <StatusBadge status={String(r.status)} />,
    },
    {
      key: 'failureReason',
      header: 'Failure Reason',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <span
          className="text-xs text-slate-500 block max-w-[165px] truncate"
          title={String(r.failureReason || '—')}
        >
          {String(r.failureReason || '—')}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortable: true,
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="text-xs font-medium">{formatINR(Number(r.amount))}</span>,
    },
    {
      key: 'createdAt',
      header: 'Date',
      sortable: true,
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(String(r.createdAt))}</span>,
    },
  ];

  const orderCols: ColumnDef<Record<string, unknown>>[] = [
    { key: 'orderNumber', header: 'Order #', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">#{String(r.orderNumber)}</span> },
    { key: 'customerName', header: 'Customer', render: (r) => <span className="font-medium">{String(r.customerName)}</span> },
    { key: 'customerCompany', header: 'Company', render: (r) => <span className="text-xs text-slate-500">{String(r.customerCompany)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={String(r.status)} /> },
    { key: 'delayDays', header: 'Delay', align: 'right', sortable: true, render: (r) => (Number(r.delayDays) > 0 ? `${String(r.delayDays)}d` : '—') },
    { key: 'totalAmount', header: 'Total', align: 'right', sortable: true, render: (r) => formatINR(Number(r.totalAmount)) },
    { key: 'orderedAt', header: 'Ordered', sortable: true, render: (r) => <span className="text-xs text-slate-500">{formatShortDate(String(r.orderedAt))}</span> },
  ];

  const productCols: ColumnDef<Record<string, unknown>>[] = [
    { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono text-xs">{String(r.sku)}</span> },
    { key: 'name', header: 'Product', sortable: true, render: (r) => <span className="font-medium">{String(r.name)}</span> },
    { key: 'category', header: 'Category', render: (r) => <span className="text-xs text-slate-500">{String(r.category)}</span> },
    { key: 'unitPrice', header: 'Unit Price', align: 'right', sortable: true, render: (r) => formatINR(Number(r.unitPrice)) },
    { key: 'stockQuantity', header: 'In Stock', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{formatNumber(Number(r.stockQuantity ?? 0))}</span> },
    { key: 'totalSold', header: 'Units Sold', align: 'right', sortable: true, render: (r) => formatNumber(Number(r.totalSold)) },
    { key: 'totalRevenue', header: 'Revenue', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(Number(r.totalRevenue))}</span> },
    { key: 'status', header: 'Stock', render: (r) => <StatusBadge status={String(r.status)} /> },
  ];

  const customerCols: ColumnDef<Record<string, unknown>>[] = [
    { key: 'customerId', header: 'ID', render: (r) => <span className="font-mono text-xs">{String(r.customerId)}</span> },
    { key: 'name', header: 'Contact', sortable: true, render: (r) => <span className="font-medium">{String(r.name)}</span> },
    { key: 'company', header: 'Company', render: (r) => String(r.company) },
    { key: 'segment', header: 'Segment', render: (r) => <StatusBadge status={String(r.segment)} /> },
    { key: 'city', header: 'City', render: (r) => String(r.city) },
    { key: 'totalOrders', header: 'Orders', align: 'right', sortable: true, render: (r) => formatNumber(Number(r.totalOrders)) },
    { key: 'lifetimeValue', header: 'Lifetime Value', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(Number(r.lifetimeValue))}</span> },
  ];

  const activeColumns =
    tab === 'transactions' ? txCols : tab === 'orders' ? orderCols : tab === 'products' ? productCols : customerCols;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Data Explorer
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Synthetic demo business records used by the NEXUS intent engine. Click any row to inspect or run live operations.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500 tabular-nums">
            {data ? `${formatNumber(data.total)} total records` : ''}
          </div>
          <button
            type="button"
            onClick={() => {
              clearActionError();
              setShowCreateOrder(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6">
        {(['transactions', 'orders', 'products', 'customers'] as TabKey[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handleTabChange(key)}
            className={`pb-2.5 text-xs font-medium capitalize border-b-2 transition-colors ${
              tab === key
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${tab}...`}
            aria-label={`Search ${tab}`}
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900"
          />
        </div>

        {tab === 'transactions' && (
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter transaction status"
            className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
          >
            <option value="all">All Statuses</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
        )}

        {tab === 'orders' && (
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter order status"
            className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
          >
            <option value="all">All Order Statuses</option>
            <option value="delivered">Delivered</option>
            <option value="delayed">Delayed</option>
            <option value="processing">Processing</option>
            <option value="shipped">Shipped</option>
            <option value="refunded">Refunded</option>
          </select>
        )}

        {tab === 'products' && (
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter product category"
            className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
          >
            <option value="all">All Categories</option>
            <option value="Cloud & Licenses">Cloud & Licenses</option>
            <option value="Networking Hardware">Networking Hardware</option>
            <option value="Security Appliances">Security Appliances</option>
            <option value="Compute & Storage">Compute & Storage</option>
            <option value="Workspace Peripherals">Workspace Peripherals</option>
          </select>
        )}

        {tab === 'customers' && (
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter customer segment"
            className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
          >
            <option value="all">All Segments</option>
            <option value="Enterprise">Enterprise</option>
            <option value="Mid-Market">Mid-Market</option>
            <option value="SMB">SMB</option>
          </select>
        )}
      </div>

      {isLoading ? (
        <LoadingSpinner label={`Loading ${tab} records...`} />
      ) : (
        <DataTable
          columns={activeColumns}
          rows={data?.items || []}
          rowKey={(r, i) => String(r._id || r.transactionId || r.orderNumber || r.sku || r.customerId || i)}
          sortBy={sortBy}
          onSort={handleSort}
          page={data?.page || 1}
          totalPages={data?.totalPages || 1}
          onPageChange={setPage}
          onRowClick={handleSelectRecord}
        />
      )}

      {/* Detail Inspector Drawer */}
      {selectedRecord && (
        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Record Detail Inspector
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tab === 'transactions' && selectedRecord.status === 'failed' && (
                <button
                  type="button"
                  disabled={busyKey === `retry-${String(selectedRecord.transactionId)}`}
                  onClick={async () => {
                    const res = await retryTransaction(String(selectedRecord.transactionId));
                    if (res?.transaction) setSelectedRecord(res.transaction);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Payment</span>
                </button>
              )}

              {tab === 'orders' && (() => {
                const orderNum = Number(selectedRecord.orderNumber);
                const status = String(selectedRecord.status);
                return (
                  <>
                    {status !== 'shipped' && status !== 'delivered' && status !== 'refunded' && status !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={busyKey === `order-status-${orderNum}`}
                        onClick={async () => {
                          const res = await updateOrderStatus(orderNum, 'shipped');
                          if (res?.order) setSelectedRecord(res.order);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Mark Shipped</span>
                      </button>
                    )}
                    {status !== 'delivered' && status !== 'refunded' && status !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={busyKey === `order-status-${orderNum}`}
                        onClick={async () => {
                          const res = await updateOrderStatus(orderNum, 'delivered');
                          if (res?.order) setSelectedRecord(res.order);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Delivered</span>
                      </button>
                    )}
                    {status !== 'refunded' && status !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={busyKey === `order-refund-${orderNum}`}
                        onClick={async () => {
                          const res = await refundOrder(orderNum);
                          if (res?.order) setSelectedRecord(res.order);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Issue Refund</span>
                      </button>
                    )}
                  </>
                );
              })()}

              {tab === 'products' && (
                <button
                  type="button"
                  disabled={busyKey === `restock-${String(selectedRecord.sku)}`}
                  onClick={async () => {
                    const res = await restockProduct(String(selectedRecord.sku), 25);
                    if (res?.product) setSelectedRecord(res.product);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Restock +25 Units</span>
                </button>
              )}

              {tab === 'customers' && (
                <button
                  type="button"
                  onClick={() => {
                    const custName = String(selectedRecord.name || '');
                    setTab('orders');
                    setPage(1);
                    setStatusFilter('all');
                    setSortBy('');
                    setSelectedRecord(null);
                    setSearch(custName);
                    clearActionError();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                >
                  <span>View Customer Orders</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close detail inspector"
              >
                <X className="w-4 h-4" />
              </button>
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

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
            {Object.entries(selectedRecord)
              .filter(([k]) => !['_id', '__v', 'createdAt', 'updatedAt', 'items', 'isMutated', 'isCreated', 'isSynthetic'].includes(k))
              .map(([k, v]) => {
                const displayVal =
                  v === null || v === undefined
                    ? '—'
                    : k === 'refundStatus'
                      ? v === 'refunded' || v === 'simulated_refunded'
                        ? 'Refunded'
                        : 'None'
                      : String(v);
                return (
                  <div key={k} className="bg-slate-50 dark:bg-slate-800/50 rounded px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-wide text-slate-500">{k}</div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                      {displayVal}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Create Order Modal */}
      {showCreateOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="create-order-title">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="create-order-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Create New Customer Order
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateOrder(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionError && (
              <div className="flex items-start gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!selectedCustomerId || !selectedProductSku) return;
                const res = await createOrder({
                  customerId: selectedCustomerId,
                  sku: selectedProductSku,
                  quantity: Math.max(1, newQuantity),
                  paymentMethod: newPaymentMethod,
                });
                if (res?.order) {
                  setShowCreateOrder(false);
                  setTab('orders');
                  setPage(1);
                  setStatusFilter('all');
                  setSearch('');
                  setSortBy('');
                  setSelectedRecord(res.order);
                }
              }}
            >
              <div>
                <label htmlFor="order-customer-select" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Customer Account
                </label>
                <select
                  id="order-customer-select"
                  value={selectedCustomerId}
                  onChange={(e) => setNewCustomerId(e.target.value)}
                  className="w-full text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 bg-white dark:bg-slate-950"
                >
                  {customerOptions.map((c) => (
                    <option key={String(c.customerId)} value={String(c.customerId)}>
                      {String(c.name)} — {String(c.company)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="order-product-select" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Product / SKU
                </label>
                <select
                  id="order-product-select"
                  value={selectedProductSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  className="w-full text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 bg-white dark:bg-slate-950"
                >
                  {productOptions.map((p) => (
                    <option key={String(p.sku)} value={String(p.sku)}>
                      {String(p.sku)} — {String(p.name)} ({formatINR(Number(p.unitPrice))})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="order-quantity-input" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quantity
                  </label>
                  <input
                    id="order-quantity-input"
                    type="number"
                    min={1}
                    max={50}
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                    className="w-full text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="order-method-select" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Payment Method
                  </label>
                  <select
                    id="order-method-select"
                    value={newPaymentMethod}
                    onChange={(e) => setNewPaymentMethod(e.target.value)}
                    className="w-full text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 bg-white dark:bg-slate-950"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Corporate Card">Corporate Card</option>
                    <option value="NetBanking">NetBanking</option>
                    <option value="Credit Card">Credit Card</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 rounded-md px-3 py-2 text-xs">
                <span className="text-slate-500">Order Total</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatINR(estimatedOrderTotal)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateOrder(false)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'create-order' || !selectedCustomerId || !selectedProductSku}
                  className="px-3.5 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50"
                >
                  {busyKey === 'create-order' ? 'Creating...' : 'Create Order & Charge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
