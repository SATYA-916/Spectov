import { ACTION_REGISTRY, ExecutionContext } from './actionRegistry.js';
import { buildExecutionPlan, ExecutionPlan } from './planner.js';
import { IntentPlan } from '../ai/schemas.js';
import { AuthUser } from '../middleware/auth.js';
import { WorkflowExecution, IExecutionStage } from '../models/WorkflowExecution.js';
import { AuditLog } from '../models/AuditLog.js';

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-6)}-${rand}`;
}

function buildInitialStages(plan: IntentPlan, executionPlan: ExecutionPlan): IExecutionStage[] {
  const now = new Date();
  return [
    {
      key: 'understand',
      label: 'Understanding request',
      status: 'completed',
      detail: `Interpreted objective "${plan.workflowName}" targeting ${plan.entity}.`,
      timestamp: now,
    },
    {
      key: 'resources',
      label: 'Identifying application resources',
      status: 'completed',
      detail: `Selected ${plan.entity} dataset and ${executionPlan.steps.length} approved operation(s).`,
      timestamp: now,
    },
    {
      key: 'plan',
      label: 'Generating workflow',
      status: 'completed',
      detail: `Sequenced ${executionPlan.steps.map((s) => s.name).join(' -> ')}.`,
      timestamp: now,
    },
    {
      key: 'permissions',
      label: 'Validating permissions',
      status: 'pending',
      detail: `Checking ${executionPlan.steps.length} action permission requirement(s).`,
      timestamp: now,
    },
    {
      key: 'execute',
      label: 'Executing approved actions',
      status: 'pending',
      detail: 'Awaiting permission check.',
      timestamp: now,
    },
    {
      key: 'verify',
      label: 'Verifying results',
      status: 'pending',
      detail: 'Awaiting execution.',
      timestamp: now,
    },
  ];
}

function formatTargetResource(plan: IntentPlan): string {
  if (plan.filters.orderNumber) return `Order #${plan.filters.orderNumber}`;
  if (plan.filters.transactionId) return `Transaction ${plan.filters.transactionId}`;
  if (plan.filters.sku) return `SKU ${plan.filters.sku}`;
  return plan.entity;
}

function buildHumanSummary(plan: IntentPlan, ctx: ExecutionContext): string {
  const stats = ctx.artifacts.statistics || {};
  if (plan.intent === 'retry_payment') {
    const tx = ctx.artifacts.transactions?.[0];
    const txId = String(stats.retriedTransactionId || tx?.transactionId || 'payment');
    const amount = Number(tx?.amount ?? 0).toLocaleString('en-IN');
    return `Payment retry succeeded for ${txId}${tx?.amount ? ` (₹${amount})` : ''}. Verified transaction status is now Succeeded.`;
  }
  if (plan.intent === 'restock_product') {
    const count = Number(stats.restockedCount ?? ctx.artifacts.products?.length ?? 1);
    const first = ctx.artifacts.products?.[0];
    if (count > 1) {
      return `Restocked ${count} low-stock catalog item(s) (+${Number(stats.restockUnitsPerItem || 25)} units each) and verified inventory levels.`;
    }
    if (first) {
      return `Restocked ${String(first.name)} (${String(first.sku)}). Verified current stock is ${Number(first.stock ?? 0)} units.`;
    }
    return `Completed inventory restock and verified catalog stock levels.`;
  }
  if (plan.intent === 'query_products') {
    const prods = ctx.artifacts.products || [];
    return `Loaded ${prods.length} matching catalog item(s) with real-time stock and status details.`;
  }
  if (plan.intent === 'query_customers') {
    const custs = ctx.artifacts.customers || [];
    return `Loaded ${custs.length} matching customer account(s) with spend and order totals.`;
  }
  if (plan.dynamicView === 'payment_investigation') {
    const failedCount = Number(stats.failedCount ?? ctx.artifacts.transactions?.length ?? 0);
    const failedAmount = Number(stats.failedAmount ?? 0).toLocaleString('en-IN');
    const topReason = ctx.artifacts.groupedTransactions?.[0];
    if (topReason) {
      return `Reviewed ${failedCount} failed payment(s) totaling ₹${failedAmount}. The leading cause is ${topReason.key} (${topReason.count} transactions, ${topReason.percentage}%).`;
    }
    return `Reviewed ${failedCount} matching payment transaction(s) totaling ₹${failedAmount}.`;
  }
  if (plan.dynamicView === 'product_comparison') {
    const prods = ctx.artifacts.products || [];
    const leader = prods[0];
    if (leader) {
      return `Compared top ${prods.length} revenue-generating products. ${String(leader.name)} leads with ₹${Number(
        leader.totalRevenue || 0
      ).toLocaleString('en-IN')} in gross revenue.`;
    }
    return `Completed product comparison across ${prods.length} catalog item(s).`;
  }
  if (plan.dynamicView === 'sales_report') {
    const rev = Number(stats.succeededAmount || 0).toLocaleString('en-IN');
    return `All done. Sales report for ${String(stats.periodLabel || 'the selected period')} is ready with ₹${rev} in settled revenue.`;
  }
  if (plan.dynamicView === 'delayed_orders') {
    const count = ctx.artifacts.orders?.length ?? 0;
    return `Located ${count} delayed order(s) with an average delay of ${String(stats.avgDelayDays ?? 0)} days.`;
  }
  if (plan.dynamicView === 'refund_execution' && ctx.artifacts.refundReceipt) {
    const r = ctx.artifacts.refundReceipt;
    return `Refund completed and verified for Order #${String(r.orderNumber)} (₹${Number(
      r.amount || 0
    ).toLocaleString('en-IN')}).`;
  }
  return plan.assistantMessage;
}

export async function runOrStageWorkflow(params: {
  user: AuthUser;
  instruction: string;
  plan: IntentPlan;
  mode: 'gemini' | 'demo_fallback';
  conversationContext: Array<{ role: 'user' | 'assistant'; content: string }>;
  confirmed?: boolean;
  existingWorkflowId?: string;
}) {
  const startedAt = Date.now();
  const { user, instruction, plan, mode, conversationContext, confirmed = false, existingWorkflowId } = params;
  const workflowId = existingWorkflowId || createId('WF');

  if (plan.status === 'needs_clarification' || plan.status === 'unsupported') {
    const doc = await WorkflowExecution.create({
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode,
      status: plan.status === 'needs_clarification' ? 'needs_clarification' : 'failed',
      assistantMessage: plan.assistantMessage,
      clarificationQuestion: plan.clarificationQuestion || null,
      dynamicView: 'none',
      plan,
      stages: [
        {
          key: 'understand',
          label: 'Understanding request',
          status: plan.status === 'needs_clarification' ? 'completed' : 'failed',
          detail: plan.assistantMessage,
          timestamp: new Date(),
        },
      ],
      results: {},
      summary: plan.assistantMessage,
      actionCount: 0,
      executionTimeMs: Date.now() - startedAt,
      conversationContext,
      createdAt: new Date(),
      completedAt: new Date(),
    });

    await AuditLog.create({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: [],
      decision: plan.status === 'needs_clarification' ? 'CLARIFICATION' : 'FAILED',
      reason: plan.assistantMessage,
      targetResource: plan.entity !== 'none' ? plan.entity : 'workspace',
      verificationStatus: 'NOT_APPLICABLE',
      metadata: {
        mode,
        outcome: plan.status,
      },
      timestamp: new Date(),
    });

    return doc.toObject();
  }

  const executionPlan: ExecutionPlan = buildExecutionPlan(plan, user.role);
  const stages = buildInitialStages(plan, executionPlan);
  const ctx: ExecutionContext = {
    user: {
      userId: user.userId,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    filters: plan.filters || {},
    artifacts: {},
  };

  if (executionPlan.hasPermissionBlock && executionPlan.blockedAction) {
    const readSteps = executionPlan.steps.filter((s) => s.category === 'read' && s.permitted);
    for (const step of readSteps) {
      try {
        await ACTION_REGISTRY[step.actionId].execute(ctx);
      } catch {
        // Ignore read context errors on rejection path
      }
    }

    const blockedName = executionPlan.blockedAction.name.toLowerCase();
    const friendlyRejection =
      executionPlan.blockedAction.actionId === 'execute_refund'
        ? `You don't have permission to issue refunds with your current role (${user.role}). A Manager or Administrator needs to approve this operation.`
        : `Your current role (${user.role}) does not have permission to ${blockedName}. Please switch to a Manager or Administrator account to continue.`;

    stages[3] = {
      key: 'permissions',
      label: 'Validating permissions',
      status: 'blocked',
      detail: friendlyRejection,
      timestamp: new Date(),
    };
    stages[4] = {
      key: 'execute',
      label: 'Executing approved actions',
      status: 'blocked',
      detail: `Blocked restricted action: ${executionPlan.blockedAction.actionId}.`,
      timestamp: new Date(),
    };
    stages[5] = {
      key: 'verify',
      label: 'Verifying results',
      status: 'blocked',
      detail: 'Operation halted before state modification.',
      timestamp: new Date(),
    };

    const rejectedWorkflow = await WorkflowExecution.create({
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode,
      status: 'rejected',
      assistantMessage: friendlyRejection,
      dynamicView: plan.dynamicView,
      plan: executionPlan as unknown as Record<string, unknown>,
      stages,
      results: {
        orders: ctx.artifacts.orders || [],
        blockedAction: executionPlan.blockedAction.actionId,
        requiredPermissions: executionPlan.missingPermissions,
      },
      summary: friendlyRejection,
      actionCount: executionPlan.steps.length,
      executionTimeMs: Date.now() - startedAt,
      conversationContext,
      createdAt: new Date(),
      completedAt: new Date(),
    });

    await AuditLog.create({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: executionPlan.steps.map((s) => s.actionId),
      decision: 'REJECTED',
      reason: friendlyRejection,
      targetResource: formatTargetResource(plan),
      verificationStatus: 'NOT_APPLICABLE',
      metadata: {
        blockedAction: executionPlan.blockedAction.actionId,
        missingPermissions: executionPlan.missingPermissions,
      },
      timestamp: new Date(),
    });

    return rejectedWorkflow.toObject();
  }

  stages[3] = {
    key: 'permissions',
    label: 'Validating permissions',
    status: 'completed',
    detail: `Verified ${user.role} role authorization for all ${executionPlan.steps.length} step(s).`,
    timestamp: new Date(),
  };

  if (executionPlan.requiresConfirmation && !confirmed) {
    for (const step of executionPlan.steps) {
      if (step.category === 'read') {
        await ACTION_REGISTRY[step.actionId].execute(ctx);
      }
    }

    const order = ctx.artifacts.orders?.[0];
    const tx = ctx.artifacts.transactions?.[0];
    const products = ctx.artifacts.products || [];
    const product = products[0];

    let notFoundMsg: string | null = null;
    let missingResource: string = plan.entity;
    if (plan.filters.orderNumber && !order) {
      notFoundMsg = `I couldn't find Order #${plan.filters.orderNumber} in the database. Please double-check the order number and try again.`;
      missingResource = `Order #${plan.filters.orderNumber}`;
    } else if (plan.filters.transactionId && !tx) {
      notFoundMsg = `I couldn't find transaction ${plan.filters.transactionId} in the database. Please double-check the transaction ID and try again.`;
      missingResource = `Transaction ${plan.filters.transactionId}`;
    } else if (plan.intent === 'restock_product' && products.length === 0) {
      notFoundMsg = plan.filters.sku
        ? `I couldn't find product SKU ${plan.filters.sku} in the catalog.`
        : `No low-stock products currently require restocking.`;
      missingResource = plan.filters.sku ? `SKU ${plan.filters.sku}` : 'product';
    }

    if (notFoundMsg) {
      stages[4] = {
        key: 'execute',
        label: 'Executing approved actions',
        status: 'failed',
        detail: notFoundMsg,
        timestamp: new Date(),
      };
      const failedDoc = await WorkflowExecution.create({
        workflowId,
        userId: user.userId,
        userEmail: user.email,
        userRole: user.role,
        instruction,
        workflowName: plan.workflowName,
        intentType: plan.intent,
        mode,
        status: 'failed',
        assistantMessage: notFoundMsg,
        dynamicView: 'none',
        plan: executionPlan as unknown as Record<string, unknown>,
        stages,
        results: {},
        summary: notFoundMsg,
        actionCount: executionPlan.steps.length,
        executionTimeMs: Date.now() - startedAt,
        conversationContext,
        createdAt: new Date(),
        completedAt: new Date(),
      });

      await AuditLog.create({
        auditId: createId('AUD'),
        workflowId,
        userId: user.userId,
        userEmail: user.email,
        userRole: user.role,
        instruction,
        intent: plan.intent,
        actionIds: executionPlan.steps.map((s) => s.actionId),
        decision: 'FAILED',
        reason: notFoundMsg,
        targetResource: missingResource,
        verificationStatus: 'FAILED',
        timestamp: new Date(),
      });

      return failedDoc.toObject();
    }

    let targetSummary = `target ${plan.entity}`;
    if (order) {
      targetSummary = `Order #${String(order.orderNumber)} (${String(order.customerName)}, ₹${Number(
        order.totalAmount || 0
      ).toLocaleString('en-IN')}, currently "${String(order.status)}")`;
    } else if (tx) {
      targetSummary = `Transaction ${String(tx.transactionId)} (${String(tx.customerName)}, ₹${Number(
        tx.amount || 0
      ).toLocaleString('en-IN')}, currently "${String(tx.status)}")`;
    } else if (products.length > 1) {
      targetSummary = `${products.length} low-stock catalog item(s) (+${Number(plan.filters.restockQuantity || 25)} units each)`;
    } else if (product) {
      targetSummary = `${String(product.name)} (${String(product.sku)}, current stock ${Number(product.stock || 0)} units)`;
    }

    const confirmMsg = `I found ${targetSummary}. Because this operation modifies business records, please review the proposed plan and confirm before I execute it.`;

    stages[4] = {
      key: 'execute',
      label: 'Executing approved actions',
      status: 'pending',
      detail: 'Awaiting explicit operator confirmation for sensitive action.',
      timestamp: new Date(),
    };

    const stagedDoc = await WorkflowExecution.create({
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode,
      status: 'awaiting_confirmation',
      assistantMessage: confirmMsg,
      dynamicView: plan.dynamicView,
      plan: executionPlan as unknown as Record<string, unknown>,
      stages,
      results: {
        orders: ctx.artifacts.orders || [],
        transactions: ctx.artifacts.transactions || [],
        products: ctx.artifacts.products || [],
      },
      summary: confirmMsg,
      actionCount: executionPlan.steps.length,
      executionTimeMs: Date.now() - startedAt,
      conversationContext,
      createdAt: new Date(),
      completedAt: null,
    });

    return stagedDoc.toObject();
  }

  const stepOutputs: Array<{
    actionId: string;
    output: Record<string, unknown>;
    verification: { verified: boolean; detail: string };
  }> = [];

  try {
    for (const step of executionPlan.steps) {
      const actionDef = ACTION_REGISTRY[step.actionId];
      const output = await actionDef.execute(ctx);
      const verification = await actionDef.verify(ctx, output);
      stepOutputs.push({ actionId: step.actionId, output, verification });
      if (!verification.verified) {
        throw new Error(verification.detail);
      }
    }

    const summary = buildHumanSummary(plan, ctx);

    stages[4] = {
      key: 'execute',
      label: 'Executing approved actions',
      status: 'completed',
      detail: `Executed ${executionPlan.steps.length} operation(s) successfully.`,
      timestamp: new Date(),
    };
    stages[5] = {
      key: 'verify',
      label: 'Verifying results',
      status: 'completed',
      detail: stepOutputs[stepOutputs.length - 1]?.verification.detail || 'All workflow outputs verified.',
      timestamp: new Date(),
    };

    const resultsPayload = {
      transactions: ctx.artifacts.transactions || [],
      groupedTransactions: ctx.artifacts.groupedTransactions || [],
      orders: ctx.artifacts.orders || [],
      products: ctx.artifacts.products || [],
      customers: ctx.artifacts.customers || [],
      salesSeries: ctx.artifacts.salesSeries || [],
      statistics: ctx.artifacts.statistics || {},
      report: ctx.artifacts.report || null,
      refundReceipt: ctx.artifacts.refundReceipt || null,
      updatedOrder: ctx.artifacts.updatedOrder || null,
      stepOutputs,
    };

    let savedWorkflow;
    if (existingWorkflowId) {
      savedWorkflow = await WorkflowExecution.findOneAndUpdate(
        { workflowId: existingWorkflowId },
        {
          $set: {
            status: 'completed',
            assistantMessage: summary,
            stages,
            results: resultsPayload,
            summary,
            executionTimeMs: Date.now() - startedAt,
            completedAt: new Date(),
          },
        },
        { new: true }
      ).lean();
    } else {
      savedWorkflow = (
        await WorkflowExecution.create({
          workflowId,
          userId: user.userId,
          userEmail: user.email,
          userRole: user.role,
          instruction,
          workflowName: plan.workflowName,
          intentType: plan.intent,
          mode,
          status: 'completed',
          assistantMessage: summary,
          dynamicView: plan.dynamicView,
          plan: executionPlan as unknown as Record<string, unknown>,
          stages,
          results: resultsPayload,
          summary,
          actionCount: executionPlan.steps.length,
          executionTimeMs: Date.now() - startedAt,
          conversationContext,
          createdAt: new Date(),
          completedAt: new Date(),
        })
      ).toObject();
    }

    await AuditLog.create({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: executionPlan.steps.map((s) => s.actionId),
      decision: confirmed ? 'CONFIRMED' : 'ALLOWED',
      reason: confirmed
        ? `Operator (${user.role}) explicitly confirmed and verified ${plan.workflowName}.`
        : `Authorized execution completed for ${user.role}.`,
      targetResource: formatTargetResource(plan),
      verificationStatus: 'VERIFIED',
      metadata: {
        mode,
        actionCount: executionPlan.steps.length,
        executionTimeMs: Date.now() - startedAt,
      },
      timestamp: new Date(),
    });

    return savedWorkflow;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Workflow execution failed.';
    stages[4] = {
      key: 'execute',
      label: 'Executing approved actions',
      status: 'failed',
      detail: message,
      timestamp: new Date(),
    };
    stages[5] = {
      key: 'verify',
      label: 'Verifying results',
      status: 'failed',
      detail: 'Verification skipped because execution failed.',
      timestamp: new Date(),
    };

    const failedWorkflow = existingWorkflowId
      ? await WorkflowExecution.findOneAndUpdate(
          { workflowId: existingWorkflowId },
          {
            $set: {
              status: 'failed',
              assistantMessage: message,
              stages,
              summary: message,
              completedAt: new Date(),
            },
          },
          { new: true }
        ).lean()
      : (
          await WorkflowExecution.create({
            workflowId,
            userId: user.userId,
            userEmail: user.email,
            userRole: user.role,
            instruction,
            workflowName: plan.workflowName,
            intentType: plan.intent,
            mode,
            status: 'failed',
            assistantMessage: message,
            dynamicView: 'none',
            plan: executionPlan as unknown as Record<string, unknown>,
            stages,
            results: {},
            summary: message,
            actionCount: executionPlan.steps.length,
            executionTimeMs: Date.now() - startedAt,
            conversationContext,
            createdAt: new Date(),
            completedAt: new Date(),
          })
        ).toObject();

    await AuditLog.create({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: executionPlan.steps.map((s) => s.actionId),
      decision: 'FAILED',
      reason: message,
      targetResource: formatTargetResource(plan),
      verificationStatus: 'FAILED',
      timestamp: new Date(),
    });

    return failedWorkflow;
  }
}
