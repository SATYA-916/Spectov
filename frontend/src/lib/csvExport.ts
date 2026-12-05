import { WorkflowExecution } from '../types';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function triggerCsvDownload(
  rows: Array<Record<string, unknown>>,
  columns: Array<{ key: string; label: string; map?: (row: Record<string, unknown>) => unknown }>,
  filename: string
): string {
  if (!rows || rows.length === 0) {
    throw new Error('No records available to export.');
  }
  const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const body = rows.map((row) =>
    columns.map((c) => escapeCsvCell(c.map ? c.map(row) : row[c.key])).join(',')
  );
  const csvContent = [header, ...body].join('\n');
  if (!csvContent.trim()) {
    throw new Error('Generated CSV file was empty.');
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function exportWorkflowResultToCsv(workflow: WorkflowExecution): string {
  const results = workflow.results || {};
  const transactions = (results.transactions as Array<Record<string, unknown>>) || [];
  const orders = (results.orders as Array<Record<string, unknown>>) || [];
  const products = (results.products as Array<Record<string, unknown>>) || [];
  const customers = (results.customers as Array<Record<string, unknown>>) || [];

  if (workflow.dynamicView === 'payment_investigation' && transactions.length > 0) {
    return triggerCsvDownload(
      transactions,
      [
        { key: 'transactionId', label: 'Transaction ID' },
        { key: 'orderNumber', label: 'Order #' },
        { key: 'customerName', label: 'Customer' },
        { key: 'amount', label: 'Amount (INR)' },
        { key: 'paymentMethod', label: 'Payment Method' },
        { key: 'gateway', label: 'Gateway' },
        { key: 'status', label: 'Status' },
        { key: 'failureReason', label: 'Failure Reason' },
        { key: 'createdAt', label: 'Timestamp' },
      ],
      `${workflow.workflowId.toLowerCase()}-report.csv`
    );
  }

  if ((workflow.dynamicView === 'product_comparison' || workflow.dynamicView === 'sales_report') && products.length > 0) {
    return triggerCsvDownload(
      products,
      [
        { key: 'sku', label: 'SKU' },
        { key: 'name', label: 'Product Name' },
        { key: 'category', label: 'Category' },
        { key: 'unitPrice', label: 'Unit Price (INR)' },
        { key: 'totalSold', label: 'Units Sold', map: (r) => r.totalSold ?? r.units ?? 0 },
        { key: 'totalRevenue', label: 'Gross Revenue (INR)', map: (r) => r.totalRevenue ?? r.revenue ?? 0 },
      ],
      `${workflow.workflowId.toLowerCase()}-report.csv`
    );
  }

  if (orders.length > 0) {
    return triggerCsvDownload(
      orders,
      [
        { key: 'orderNumber', label: 'Order #' },
        { key: 'customerName', label: 'Customer' },
        { key: 'customerCompany', label: 'Company' },
        { key: 'totalAmount', label: 'Amount (INR)' },
        { key: 'status', label: 'Status' },
        { key: 'delayDays', label: 'Delay (Days)' },
        { key: 'delayReason', label: 'Delay Reason' },
        { key: 'orderedAt', label: 'Ordered At' },
      ],
      `${workflow.workflowId.toLowerCase()}-report.csv`
    );
  }

  if (customers.length > 0) {
    return triggerCsvDownload(
      customers,
      [
        { key: 'customerId', label: 'Customer ID' },
        { key: 'name', label: 'Name' },
        { key: 'company', label: 'Company' },
        { key: 'segment', label: 'Segment' },
        { key: 'city', label: 'City' },
        { key: 'totalOrders', label: 'Total Orders' },
        { key: 'lifetimeValue', label: 'Lifetime Value (INR)' },
      ],
      `${workflow.workflowId.toLowerCase()}-report.csv`
    );
  }

  throw new Error('No tabular records available to export for this workflow.');
}
