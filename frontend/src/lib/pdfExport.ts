import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WorkflowExecution } from '../types';
import { formatINR, formatDateTime } from './format';

export function exportWorkflowPdf(workflow: WorkflowExecution): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('NEXUS — Operational Report', 40, 46);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`${workflow.workflowName} (${workflow.workflowId})`, 40, 64);
  doc.text(`Generated: ${formatDateTime(new Date())} | Role: ${workflow.userRole}`, 40, 78);

  doc.setDrawColor(226, 232, 240);
  doc.line(40, 90, 555, 90);

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  const splitSummary = doc.splitTextToSize(workflow.summary || workflow.assistantMessage, 515);
  doc.text(splitSummary, 40, 110);

  let startY = 115 + splitSummary.length * 14;

  const report = workflow.results?.report;
  if (report?.highlights && report.highlights.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    report.highlights.forEach((line) => {
      const wrapped = doc.splitTextToSize(`• ${line}`, 510);
      doc.text(wrapped, 44, startY);
      startY += wrapped.length * 13;
    });
    startY += 10;
  }

  const txs = workflow.results?.transactions || [];
  const products = workflow.results?.products || [];
  const orders = workflow.results?.orders || [];

  if (workflow.dynamicView === 'payment_investigation' && txs.length > 0) {
    autoTable(doc, {
      startY,
      head: [['Transaction ID', 'Order #', 'Customer', 'Method', 'Amount', 'Failure Reason']],
      body: txs.slice(0, 40).map((t) => [
        String(t.transactionId),
        `#${String(t.orderNumber)}`,
        String(t.customerName),
        String(t.paymentMethod),
        formatINR(Number(t.amount)),
        String(t.failureReason || 'N/A'),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [79, 70, 229] },
    });
  } else if ((workflow.dynamicView === 'product_comparison' || workflow.dynamicView === 'sales_report') && products.length > 0) {
    autoTable(doc, {
      startY,
      head: [['SKU', 'Product', 'Category', 'Units Sold', 'Revenue']],
      body: products.map((p) => [
        String(p.sku),
        String(p.name),
        String(p.category),
        String(p.totalSold ?? p.units ?? 0),
        formatINR(Number(p.totalRevenue ?? p.revenue ?? 0)),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [79, 70, 229] },
    });
  } else if (orders.length > 0) {
    autoTable(doc, {
      startY,
      head: [['Order #', 'Customer', 'Company', 'Amount', 'Status', 'Delay']],
      body: orders.slice(0, 40).map((o) => [
        `#${String(o.orderNumber)}`,
        String(o.customerName),
        String(o.customerCompany),
        formatINR(Number(o.totalAmount)),
        String(o.status),
        `${String(o.delayDays || 0)}d`,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [79, 70, 229] },
    });
  }

  doc.save(`${workflow.workflowId.toLowerCase()}-nexus-report.pdf`);
}
