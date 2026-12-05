import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { InterpretRequestSchema } from '../ai/schemas.js';
import { interpretIntentWithAI } from '../ai/intentEngine.js';
import { runOrStageWorkflow } from '../workflow/executor.js';
import { WorkflowExecution } from '../models/WorkflowExecution.js';
import { AuditLog } from '../models/AuditLog.js';

const ConfirmSchema = z.object({
  workflowId: z.string().min(3),
  refundReason: z.string().optional(),
});

const CancelSchema = z.object({
  workflowId: z.string().min(3),
  reason: z.string().optional(),
});

export async function runIntent(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { instruction, conversationHistory = [], previousPlan = null } = InterpretRequestSchema.parse(req.body);
  const { plan, mode, fallbackReason } = await interpretIntentWithAI({
    instruction,
    conversationHistory,
    previousPlan,
  });

  const updatedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [
    ...conversationHistory,
    { role: 'user', content: instruction },
    { role: 'assistant', content: plan.assistantMessage },
  ];

  const workflow = await runOrStageWorkflow({
    user: req.user,
    instruction,
    plan,
    mode,
    conversationContext: updatedHistory,
    confirmed: false,
  });

  res.json({
    workflow,
    interpretedPlan: plan,
    mode,
    fallbackReason: fallbackReason || null,
  });
}

export async function confirmWorkflow(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { workflowId, refundReason } = ConfirmSchema.parse(req.body);
  const existing = await WorkflowExecution.findOne({ workflowId });
  if (!existing) {
    res.status(404).json({
      error: 'Workflow not found',
      message: 'Could not find the pending workflow to confirm.',
    });
    return;
  }

  if (existing.status !== 'awaiting_confirmation') {
    res.status(400).json({
      error: 'Invalid workflow state',
      message: `This workflow is already in "${existing.status}" state.`,
    });
    return;
  }

  const storedPlan = existing.plan as {
    intent: string;
    workflowName: string;
    entity: 'transactions' | 'orders' | 'products' | 'customers' | 'sales' | 'none';
    dynamicView:
      | 'payment_investigation'
      | 'product_comparison'
      | 'sales_report'
      | 'delayed_orders'
      | 'refund_execution'
      | 'generic_results'
      | 'none';
    filters: Record<string, unknown>;
    steps: Array<{ actionId: string }>;
  };

  const reconstructedPlan = {
    status: 'ready' as const,
    intent: storedPlan.intent || existing.intentType,
    workflowName: storedPlan.workflowName || existing.workflowName,
    entity: storedPlan.entity || 'orders',
    dynamicView: storedPlan.dynamicView || existing.dynamicView,
    assistantMessage: existing.assistantMessage,
    filters: {
      ...(storedPlan.filters || {}),
      ...(refundReason ? { refundReason } : {}),
    },
    actions: (storedPlan.steps || []).map((s) => s.actionId) as Array<
      | 'fetch_transactions'
      | 'filter_transactions'
      | 'group_transactions'
      | 'fetch_orders'
      | 'fetch_products'
      | 'fetch_customers'
      | 'find_delayed_orders'
      | 'compare_products'
      | 'calculate_sales'
      | 'calculate_statistics'
      | 'generate_report'
      | 'export_csv'
      | 'update_order_status'
      | 'execute_refund'
      | 'retry_payment'
      | 'restock_product'
    >,
  };

  const updated = await runOrStageWorkflow({
    user: req.user,
    instruction: existing.instruction,
    plan: reconstructedPlan,
    mode: existing.mode,
    conversationContext: existing.conversationContext || [],
    confirmed: true,
    existingWorkflowId: workflowId,
  });

  res.json({ workflow: updated });
}

export async function cancelWorkflow(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { workflowId, reason } = CancelSchema.parse(req.body);
  const existing = await WorkflowExecution.findOne({ workflowId });
  if (!existing) {
    res.status(404).json({ error: 'Workflow not found' });
    return;
  }

  existing.status = 'cancelled';
  existing.assistantMessage = reason || 'Operation cancelled by operator before execution.';
  existing.summary = existing.assistantMessage;
  existing.completedAt = new Date();
  await existing.save();

  await AuditLog.create({
    auditId: `AUD-${Date.now().toString().slice(-6)}`,
    workflowId,
    userId: req.user.userId,
    userEmail: req.user.email,
    userRole: req.user.role,
    instruction: existing.instruction,
    intent: existing.intentType,
    actionIds: [],
    decision: 'CANCELLED',
    reason: existing.assistantMessage,
    targetResource: existing.workflowName,
    verificationStatus: 'NOT_APPLICABLE',
    timestamp: new Date(),
  });

  res.json({ workflow: existing.toObject() });
}
