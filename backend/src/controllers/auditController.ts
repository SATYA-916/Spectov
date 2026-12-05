import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import { buildTableCsv } from '../services/reportingService.js';

function buildAuditFilter(query: Record<string, unknown>) {
  const filter: Record<string, unknown> = {};
  if (query.decision && query.decision !== 'all') {
    filter.decision = String(query.decision);
  }
  if (query.role && query.role !== 'all') {
    filter.userRole = String(query.role);
  }
  if (query.search) {
    const s = String(query.search).trim();
    filter.$or = [
      { instruction: { $regex: s, $options: 'i' } },
      { auditId: { $regex: s, $options: 'i' } },
      { workflowId: { $regex: s, $options: 'i' } },
      { reason: { $regex: s, $options: 'i' } },
    ];
  }
  return filter;
}

export async function listAuditLogs(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter = buildAuditFilter(req.query as Record<string, unknown>);
  const items = await AuditLog.find(filter).sort({ timestamp: -1 }).limit(100).lean();
  res.json({ items });
}

export async function exportAuditLogsCsv(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter = buildAuditFilter(req.query as Record<string, unknown>);
  const items = await AuditLog.find(filter).sort({ timestamp: -1 }).limit(500).lean();

  const { filename, csv } = buildTableCsv(
    items.map((a) => ({
      auditId: a.auditId,
      workflowId: a.workflowId,
      timestamp: a.timestamp ? new Date(a.timestamp).toISOString() : '',
      userRole: a.userRole,
      userEmail: a.userEmail,
      instruction: a.instruction,
      intent: a.intent,
      actionIds: (a.actionIds || []).join('; '),
      decision: a.decision,
      verificationStatus: a.verificationStatus,
      reason: a.reason,
    })),
    [
      { key: 'auditId', label: 'Audit ID' },
      { key: 'workflowId', label: 'Workflow ID' },
      { key: 'timestamp', label: 'Timestamp' },
      { key: 'userRole', label: 'Role' },
      { key: 'userEmail', label: 'Actor Email' },
      { key: 'instruction', label: 'Instruction' },
      { key: 'intent', label: 'Intent' },
      { key: 'actionIds', label: 'Actions' },
      { key: 'decision', label: 'Decision' },
      { key: 'verificationStatus', label: 'Verification' },
      { key: 'reason', label: 'Outcome Reason' },
    ],
    `nexus-audit-trail-${Date.now()}.csv`
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
}
