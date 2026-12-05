import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { WorkflowExecution } from '../../types';
import { exportWorkflowResultToCsv } from '../../lib/csvExport';
import { exportWorkflowPdf } from '../../lib/pdfExport';
import { useWorkspace } from '../../context/WorkspaceContext';

export function ReportExportButtons({ workflow }: { workflow: WorkflowExecution }) {
  const { showToast } = useWorkspace();
  const [exportingCsv, setExportingCsv] = useState(false);

  function handleCsv() {
    setExportingCsv(true);
    try {
      const filename = exportWorkflowResultToCsv(workflow);
      showToast(`Exported CSV report (${filename})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No records available to export.');
    } finally {
      setExportingCsv(false);
    }
  }

  function handlePdf() {
    exportWorkflowPdf(workflow);
    showToast(`Downloaded PDF report (${workflow.workflowId.toLowerCase()}-nexus-report.pdf)`);
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={exportingCsv}
        onClick={handleCsv}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 disabled:opacity-50"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
      </button>
      <button
        type="button"
        onClick={handlePdf}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
      >
        <FileText className="w-3.5 h-3.5" />
        <span>Download PDF</span>
      </button>
    </div>
  );
}
