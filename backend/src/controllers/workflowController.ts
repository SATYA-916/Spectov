import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { WorkflowExecution } from '../models/WorkflowExecution.js';
import { buildWorkflowCsv, buildTableCsv } from '../services/reportingService.js';

function buildWorkflowFilter(query: Record<string, unknown>) {
  const filter: Record<string, unknown> = {};
  if (query.status && query.status !== 'all') {
    filter.status = String(query.status);
  }
  if (query.search) {
    const s = String(query.search).trim();
    filter.$or = [
      { instruction: { $regex: s, $options: 'i' } },
      { workflowName: { $regex: s, $options: 'i' } },
      { workflowId: { $regex: s, $options: 'i' } },
    ];
  }
  return filter;
}

export async function listWorkflows(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter = buildWorkflowFilter(req.query as Record<string, unknown>);
  const items = await WorkflowExecution.find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .select('-results.transactions -results.orders -results.customers')
    .lean();

  res.json({ items });
}

export async function exportWorkflowHistoryCsv(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter = buildWorkflowFilter(req.query as Record<string, unknown>);
  const items = await WorkflowExecution.find(filter)
    .sort({ createdAt: -1 })
    .limit(500)
    .select('workflowId workflowName instruction userRole userEmail actionCount status mode createdAt')
    .lean();

  const { filename, csv } = buildTableCsv(
    items.map((w) => ({
      workflowId: w.workflowId,
      workflowName: w.workflowName,
      instruction: w.instruction,
      userRole: w.userRole,
      userEmail: w.userEmail,
      actionCount: w.actionCount,
      status: w.status,
      mode: w.mode,
      createdAt: w.createdAt ? new Date(w.createdAt).toISOString() : '',
    })),
    [
      { key: 'workflowId', label: 'Workflow ID' },
      { key: 'workflowName', label: 'Workflow Name' },
      { key: 'instruction', label: 'Instruction' },
      { key: 'userRole', label: 'Role' },
      { key: 'userEmail', label: 'Actor Email' },
      { key: 'actionCount', label: 'Actions' },
      { key: 'status', label: 'Status' },
      { key: 'mode', label: 'Engine Mode' },
      { key: 'createdAt', label: 'Executed At' },
    ],
    `nexus-workflow-history-${Date.now()}.csv`
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
}

export async function getWorkflowById(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { workflowId } = req.params;
  const workflow = await WorkflowExecution.findOne({ workflowId }).lean();
  if (!workflow) {
    res.status(404).json({ error: 'Workflow not found' });
    return;
  }
  res.json({ workflow });
}

export async function exportWorkflowCsv(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { workflowId } = req.params;
  const workflow = await WorkflowExecution.findOne({ workflowId }).lean();
  if (!workflow) {
    res.status(404).json({ error: 'Workflow not found' });
    return;
  }

  const { filename, csv } = buildWorkflowCsv({
    workflowId: workflow.workflowId,
    dynamicView: workflow.dynamicView,
    results: workflow.results as Record<string, unknown>,
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
}
