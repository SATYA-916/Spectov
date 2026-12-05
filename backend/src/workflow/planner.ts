import { ACTION_REGISTRY, ActionDefinition } from './actionRegistry.js';
import { ActionId, IntentPlan } from '../ai/schemas.js';
import { hasPermission } from '../middleware/rbac.js';
import { UserRole } from '../models/User.js';

export interface PlannedStep {
  order: number;
  actionId: ActionId;
  name: string;
  description: string;
  category: 'read' | 'reporting' | 'write';
  requiredPermissions: string[];
  requiresConfirmation: boolean;
  permitted: boolean;
}

export interface ExecutionPlan {
  intent: string;
  workflowName: string;
  entity: string;
  dynamicView: IntentPlan['dynamicView'];
  filters: IntentPlan['filters'];
  steps: PlannedStep[];
  requiresConfirmation: boolean;
  hasPermissionBlock: boolean;
  blockedAction?: PlannedStep;
  missingPermissions: string[];
}

export function buildExecutionPlan(plan: IntentPlan, userRole: UserRole): ExecutionPlan {
  const orderedActions: ActionId[] = [];
  const pushUnique = (id: ActionId) => {
    if (!orderedActions.includes(id) && ACTION_REGISTRY[id]) {
      orderedActions.push(id);
    }
  };

  for (const actionId of plan.actions) {
    // Avoid redundant duplicate fetch/filter steps on the same entity
    if (actionId === 'filter_transactions' && (plan.actions.includes('fetch_transactions') || orderedActions.includes('fetch_transactions'))) {
      pushUnique('fetch_transactions');
      continue;
    }
    if (actionId === 'fetch_products' && plan.actions.includes('compare_products')) {
      continue;
    }

    if (actionId === 'group_transactions' && !orderedActions.includes('fetch_transactions')) {
      pushUnique('fetch_transactions');
    }
    if (actionId === 'execute_refund' && !orderedActions.includes('fetch_orders')) {
      pushUnique('fetch_orders');
    }
    if (actionId === 'update_order_status' && !orderedActions.includes('fetch_orders')) {
      pushUnique('fetch_orders');
    }
    if (actionId === 'retry_payment' && !orderedActions.includes('fetch_transactions')) {
      pushUnique('fetch_transactions');
    }
    if (actionId === 'restock_product' && !orderedActions.includes('fetch_products')) {
      pushUnique('fetch_products');
    }
    if (actionId === 'generate_report' && !orderedActions.includes('calculate_statistics')) {
      pushUnique('calculate_statistics');
    }
    pushUnique(actionId);
  }

  const steps: PlannedStep[] = orderedActions.map((actionId, idx) => {
    const def: ActionDefinition = ACTION_REGISTRY[actionId];
    const permitted = hasPermission(userRole, def.requiredPermissions);
    const stepName =
      actionId === 'group_transactions' && plan.filters?.groupBy === 'failureReason'
        ? 'Analyse Failures'
        : def.name;
    return {
      order: idx + 1,
      actionId,
      name: stepName,
      description: def.description,
      category: def.category,
      requiredPermissions: def.requiredPermissions,
      requiresConfirmation: def.requiresConfirmation,
      permitted,
    };
  });

  const blockedStep = steps.find((s) => !s.permitted);
  const missingPermissions = blockedStep ? blockedStep.requiredPermissions : [];

  return {
    intent: plan.intent,
    workflowName: plan.workflowName,
    entity: plan.entity,
    dynamicView: plan.dynamicView,
    filters: plan.filters,
    steps,
    requiresConfirmation: steps.some((s) => s.requiresConfirmation),
    hasPermissionBlock: Boolean(blockedStep),
    blockedAction: blockedStep,
    missingPermissions,
  };
}
