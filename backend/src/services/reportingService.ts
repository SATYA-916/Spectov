function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildWorkflowCsv(workflow: {
  workflowId: string;
  dynamicView: string;
  results?: Record<string, unknown>;
}): { filename: string; csv: string } {
  const results = workflow.results || {};
  let rows: Array<Record<string, unknown>> = [];
  let columns: Array<{ key: string; label: string }> = [];

  const transactions = (results.transactions as Array<Record<string, unknown>>) || [];
  const orders = (results.orders as Array<Record<string, unknown>>) || [];
  const products = (results.products as Array<Record<string, unknown>>) || [];
  const customers = (results.customers as Array<Record<string, unknown>>) || [];

  if (workflow.dynamicView === 'payment_investigation' && transactions.length > 0) {
    rows = transactions;
    columns = [
      { key: 'transactionId', label: 'Transaction ID' },
      { key: 'orderNumber', label: 'Order #' },
      { key: 'customerName', label: 'Customer' },
      { key: 'amount', label: 'Amount (INR)' },
      { key: 'paymentMethod', label: 'Payment Method' },
      { key: 'gateway', label: 'Gateway' },
      { key: 'status', label: 'Status' },
      { key: 'failureReason', label: 'Failure Reason' },
      { key: 'createdAt', label: 'Timestamp' },
    ];
  } else if ((workflow.dynamicView === 'product_comparison' || workflow.dynamicView === 'sales_report') && products.length > 0) {
    rows = products;
    columns = [
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Product Name' },
      { key: 'category', label: 'Category' },
      { key: 'unitPrice', label: 'Unit Price (INR)' },
      { key: 'totalSold', label: 'Units Sold' },
      { key: 'totalRevenue', label: 'Gross Revenue (INR)' },
    ];
  } else if (orders.length > 0) {
    rows = orders;
    columns = [
      { key: 'orderNumber', label: 'Order #' },
      { key: 'customerName', label: 'Customer' },
      { key: 'customerCompany', label: 'Company' },
      { key: 'totalAmount', label: 'Amount (INR)' },
      { key: 'status', label: 'Status' },
      { key: 'delayDays', label: 'Delay (Days)' },
      { key: 'delayReason', label: 'Delay Reason' },
      { key: 'orderedAt', label: 'Ordered At' },
    ];
  } else if (customers.length > 0) {
    rows = customers;
    columns = [
      { key: 'customerId', label: 'Customer ID' },
      { key: 'name', label: 'Name' },
      { key: 'company', label: 'Company' },
      { key: 'segment', label: 'Segment' },
      { key: 'city', label: 'City' },
      { key: 'totalOrders', label: 'Total Orders' },
      { key: 'lifetimeValue', label: 'Lifetime Value (INR)' },
    ];
  }

  if (columns.length === 0) {
    return {
      filename: `${workflow.workflowId}-report.csv`,
      csv: 'Notice\nNo tabular records were attached to this workflow.',
    };
  }

  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) =>
    columns
      .map((c) => {
        const val =
          c.key === 'totalRevenue' && row.totalRevenue === undefined
            ? row.revenue
            : c.key === 'totalSold' && row.totalSold === undefined
              ? row.units
              : row[c.key];
        return escapeCsvCell(val);
      })
      .join(',')
  );

  return {
    filename: `${workflow.workflowId.toLowerCase()}-export.csv`,
    csv: [headerLine, ...dataLines].join('\n'),
  };
}

export function buildTableCsv(
  rows: Array<Record<string, unknown>>,
  columns: Array<{ key: string; label: string }>,
  filename: string
): { filename: string; csv: string } {
  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) => columns.map((c) => escapeCsvCell(row[c.key])).join(','));
  return {
    filename,
    csv: [headerLine, ...dataLines].join('\n'),
  };
}
