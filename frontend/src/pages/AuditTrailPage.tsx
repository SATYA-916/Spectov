import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Download } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { triggerCsvDownload } from '../lib/csvExport';
import { AuditLogEntry } from '../types';
import { DataTable, ColumnDef } from '../components/shared/DataTable';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { formatDateTime } from '../lib/format';
import { useWorkspace } from '../context/WorkspaceContext';

export function AuditTrailPage() {
  const [decisionFilter, setDecisionFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const { showToast } = useWorkspace();

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', decisionFilter, roleFilter, search],
    queryFn: () =>
      apiRequest<{ items: AuditLogEntry[] }>(
        `/audit?decision=${encodeURIComponent(decisionFilter)}&role=${encodeURIComponent(
          roleFilter
        )}&search=${encodeURIComponent(search)}`
      ),
  });

  function handleExport() {
    setExporting(true);
    try {
      const rows = (data?.items || []).map((a) => ({
        auditId: a.auditId,
        workflowId: a.workflowId,
        timestamp: a.timestamp,
        userRole: a.userRole,
        userEmail: a.userEmail,
        instruction: a.instruction,
        actionIds: (a.actionIds || []).join('; '),
        decision: a.decision,
        verificationStatus: a.verificationStatus,
        reason: a.reason,
      }));
      const filename = triggerCsvDownload(
        rows,
        [
          { key: 'auditId', label: 'Audit ID' },
          { key: 'workflowId', label: 'Workflow ID' },
          { key: 'timestamp', label: 'Timestamp' },
          { key: 'userRole', label: 'Role' },
          { key: 'userEmail', label: 'Actor Email' },
          { key: 'instruction', label: 'Instruction' },
          { key: 'actionIds', label: 'Actions' },
          { key: 'decision', label: 'Outcome' },
          { key: 'verificationStatus', label: 'Verification' },
          { key: 'reason', label: 'Outcome Reason' },
        ],
        `nexus-audit-trail-${Date.now()}.csv`
      );
      showToast(`Exported audit trail (${filename})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No audit records to export.');
    } finally {
      setExporting(false);
    }
  }

  const columns: ColumnDef<AuditLogEntry>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <div className="w-[96px]">
          <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
            {formatDateTime(r.timestamp)}
          </div>
          <div className="font-mono text-[10px] text-slate-400 truncate" title={r.workflowId}>
            {r.workflowId}
          </div>
        </div>
      ),
    },
    {
      key: 'userRole',
      header: 'Actor',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <div className="w-[125px]">
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{r.userRole}</div>
          <div className="text-[11px] text-slate-500 truncate" title={r.userEmail}>
            {r.userEmail}
          </div>
        </div>
      ),
    },
    {
      key: 'instruction',
      header: 'Instruction & Outcome Reason',
      cellClassName: 'whitespace-normal',
      render: (r) => (
        <div className="min-w-[180px] max-w-[260px]">
          <div
            className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug line-clamp-2"
            title={r.instruction || ''}
          >
            "{r.instruction || '—'}"
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug line-clamp-2" title={r.reason || ''}>
            {r.reason || '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'actionIds',
      header: 'Actions',
      cellClassName: 'whitespace-normal',
      render: (r) => {
        const actions = Array.isArray(r.actionIds) ? r.actionIds : [];
        return (
          <div className="max-w-[165px] flex flex-wrap gap-1">
            {actions.length > 0 ? (
              actions.map((id, idx) => (
                <span
                  key={`${id}-${idx}`}
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {id === 'simulate_refund' ? 'execute_refund' : id}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'decision',
      header: 'Outcome',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <StatusBadge status={r.decision || 'ALLOWED'} />,
    },
    {
      key: 'verificationStatus',
      header: 'Verification',
      cellClassName: 'whitespace-nowrap',
      render: (r) => <StatusBadge status={r.verificationStatus || 'NOT_APPLICABLE'} />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Audit Trail</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            A complete, transparent record of every request, permission check, clarification, and verified change.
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
            placeholder="Search audit logs..."
            aria-label="Search audit logs"
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900"
          />
        </div>

        <select
          value={decisionFilter}
          onChange={(e) => setDecisionFilter(e.target.value)}
          aria-label="Filter by audit outcome"
          className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
        >
          <option value="all">All Outcomes</option>
          <option value="ALLOWED">ALLOWED</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="CLARIFICATION">CLARIFICATION</option>
          <option value="CANCELLED">CANCELLED</option>
          <option value="FAILED">FAILED</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filter by role"
          className="text-xs border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900"
        >
          <option value="all">All Roles</option>
          <option value="ANALYST">ANALYST</option>
          <option value="MANAGER">MANAGER</option>
          <option value="ADMIN">ADMIN</option>
        </select>
      </div>

      {isLoading ? (
        <LoadingSpinner label="Loading audit records..." />
      ) : (
        <DataTable columns={columns} rows={data?.items || []} rowKey={(r) => r.auditId} />
      )}
    </div>
  );
}
