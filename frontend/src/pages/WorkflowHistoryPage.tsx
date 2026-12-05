import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Search, RotateCcw, Download } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { triggerCsvDownload } from '../lib/csvExport';
import { WorkflowExecution } from '../types';
import { DataTable, ColumnDef } from '../components/shared/DataTable';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { formatDateTime } from '../lib/format';
import { useWorkspace } from '../context/WorkspaceContext';

export function WorkflowHistoryPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exporting, setExporting] = useState(false);
  const { setActiveWorkflow, setDraftInstruction, showToast } = useWorkspace();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', statusFilter, search],
    queryFn: () =>
      apiRequest<{ items: WorkflowExecution[] }>(
        `/workflows?status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(search)}`
      ),
  });

  async function handleInspect(wf: WorkflowExecution) {
    const res = await apiRequest<{ workflow: WorkflowExecution }>(`/workflows/${encodeURIComponent(wf.workflowId)}`);
    setActiveWorkflow(res.workflow);
    navigate(res.workflow.dynamicView === 'none' ? '/studio' : '/results');
  }

  function handleRerun(wf: WorkflowExecution) {
    setDraftInstruction(wf.instruction);
    navigate('/studio');
  }

  function handleExport() {
    setExporting(true);
    try {
      const rows = (data?.items || []).map((w) => ({
        workflowId: w.workflowId,
        workflowName: w.workflowName,
        instruction: w.instruction,
        userRole: w.userRole,
        actionCount: w.actionCount,
        status: w.status,
        mode: w.mode,
        createdAt: w.createdAt,
      }));
      const filename = triggerCsvDownload(
        rows,
        [
          { key: 'workflowId', label: 'Workflow ID' },
          { key: 'workflowName', label: 'Workflow Name' },
          { key: 'instruction', label: 'Instruction' },
          { key: 'userRole', label: 'Role' },
          { key: 'actionCount', label: 'Steps' },
          { key: 'status', label: 'Status' },
          { key: 'mode', label: 'Engine Mode' },
          { key: 'createdAt', label: 'Executed At' },
        ],
        `nexus-workflow-history-${Date.now()}.csv`
      );
      showToast(`Exported workflow history (${filename})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No workflow records to export.');
    } finally {
      setExporting(false);
    }
  }

  const columns: ColumnDef<WorkflowExecution>[] = [
    {
      key: 'workflowId',
      header: 'Workflow',
      cellClassName: 'whitespace-nowrap',
      render: (r) => (
        <span className="font-mono text-[11px] font-medium block max-w-[110px] truncate" title={r.workflowId}>
          {r.workflowId}
        </span>
      ),
    },
    {
      key: 'workflowName',
      header: 'Name & Instruction',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <div className="max-w-[270px] min-w-[170px]">
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate" title={r.workflowName}>
            {r.workflowName}
          </div>
          <div className="text-[11px] text-slate-500 truncate" title={r.instruction}>
            "{r.instruction}"
          </div>
        </div>
      ),
    },
    {
      key: 'userRole',
      header: 'Role',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="text-[11px] font-medium">{r.userRole}</span>,
    },
    {
      key: 'actionCount',
      header: 'Steps',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="text-xs">{r.actionCount}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'createdAt',
      header: 'Executed',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <span className="text-[11px] text-slate-500">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleRerun(r);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200"
            title="Load original intent into Intent Studio"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Re-run</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleInspect(r);
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
          >
            <span>Open</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Workflow History
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Review past requests, jump back into their results, re-run any goal in Intent Studio, or export the log.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows or instructions..."
            aria-label="Search workflows"
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter workflow status"
          className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected</option>
          <option value="awaiting_confirmation">Awaiting Confirmation</option>
          <option value="needs_clarification">Needs Input</option>
          <option value="cancelled">Cancelled</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {isLoading ? (
        <LoadingSpinner label="Loading workflow history..." />
      ) : (
        <DataTable
          columns={columns}
          rows={data?.items || []}
          rowKey={(r) => r.workflowId}
          onRowClick={handleInspect}
          emptyMessage="No workflows match your current filter."
        />
      )}
    </div>
  );
}
