import { useState } from 'react';
import { Code2, Check, X, ShieldAlert, Lock } from 'lucide-react';
import { WorkflowExecution } from '../../types';
import { StatusBadge } from '../shared/StatusBadge';
import { formatINR } from '../../lib/format';

interface PlanPreviewProps {
  workflow: WorkflowExecution;
  onConfirm?: (workflowId: string, refundReason?: string) => void;
  onCancel?: (workflowId: string) => void;
  isProcessing?: boolean;
}

export function PlanPreview({ workflow, onConfirm, onCancel, isProcessing = false }: PlanPreviewProps) {
  const [showTechnical, setShowTechnical] = useState(false);
  const defaultNote =
    workflow.intentType === 'refund_order'
      ? 'Customer requested refund verified in Intent Studio'
      : workflow.intentType === 'retry_payment'
      ? 'Retry failed payment approved in Intent Studio'
      : workflow.intentType === 'restock_product'
      ? 'Inventory restock approved in Intent Studio'
      : 'Approved order status update in Intent Studio';
  const [refundReason, setRefundReason] = useState(defaultNote);
  const steps = Array.isArray(workflow.plan?.steps) ? workflow.plan.steps : [];
  const targetOrder = Array.isArray(workflow.results?.orders)
    ? (workflow.results.orders[0] as Record<string, unknown> | undefined)
    : undefined;
  const targetTransaction = Array.isArray(workflow.results?.transactions)
    ? (workflow.results.transactions[0] as Record<string, unknown> | undefined)
    : undefined;
  const targetProducts = Array.isArray(workflow.results?.products)
    ? (workflow.results.products as Array<Record<string, unknown>>)
    : [];
  const targetProduct = targetProducts[0];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{workflow.workflowName}</h3>
            <StatusBadge status={workflow.status} />
          </div>
          <div className="mt-1 text-xs text-slate-500 flex items-center gap-2">
            <span className="font-mono">{workflow.workflowId}</span>
            <span>•</span>
            <span>
              Engine: {workflow.mode === 'gemini' ? 'Gemini Model Assist' : 'Deterministic Intent Engine'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowTechnical((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{showTechnical ? 'Hide Technical Details' : 'Technical Details'}</span>
        </button>
      </div>

      {/* Human-readable step plan */}
      {steps.length > 0 && (
        <div className="border-t border-slate-100 dark:border-slate-800 pt-3 min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Generated Workflow Plan
          </div>
          <div className="grid gap-2 min-w-0">
            {steps.map((step) => (
              <div
                key={step.actionId}
                className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2 px-3 py-2 rounded bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {step.order}. {step.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                    {step.description}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {step.requiresConfirmation && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                      <Lock className="w-2.5 h-2.5" /> Approval Required
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      step.permitted ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {step.permitted ? 'Permitted' : 'Restricted'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Gate for Sensitive Actions */}
      {workflow.status === 'awaiting_confirmation' && onConfirm && onCancel && (
        <div className="border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                Please confirm this action
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                This will modify workspace records. Review the details below before proceeding.
              </p>
            </div>
          </div>

          {targetOrder && (
            <div className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800 rounded p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Order</div>
                <div className="font-mono font-semibold">#{String(targetOrder.orderNumber)}</div>
              </div>
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="font-medium">{String(targetOrder.customerName)}</div>
              </div>
              <div>
                <div className="text-slate-500">Amount</div>
                <div className="font-semibold tabular-nums">{formatINR(Number(targetOrder.totalAmount))}</div>
              </div>
              <div>
                <div className="text-slate-500">Current Status</div>
                <StatusBadge status={String(targetOrder.status)} />
              </div>
            </div>
          )}

          {!targetOrder && targetTransaction && (
            <div className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800 rounded p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Transaction</div>
                <div className="font-mono font-semibold">{String(targetTransaction.transactionId)}</div>
              </div>
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="font-medium">{String(targetTransaction.customerName)}</div>
              </div>
              <div>
                <div className="text-slate-500">Amount</div>
                <div className="font-semibold tabular-nums">{formatINR(Number(targetTransaction.amount))}</div>
              </div>
              <div>
                <div className="text-slate-500">Current Status</div>
                <StatusBadge status={String(targetTransaction.status)} />
              </div>
            </div>
          )}

          {!targetOrder && !targetTransaction && targetProduct && (
            <div className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800 rounded p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Product</div>
                <div className="font-medium">{targetProducts.length > 1 ? `${targetProducts.length} low-stock SKUs` : String(targetProduct.name)}</div>
              </div>
              <div>
                <div className="text-slate-500">SKU</div>
                <div className="font-mono font-semibold">{targetProducts.length > 1 ? 'Batch Restock' : String(targetProduct.sku)}</div>
              </div>
              <div>
                <div className="text-slate-500">Current Stock</div>
                <div className="font-semibold tabular-nums">{Number(targetProduct.stock || 0)} units</div>
              </div>
              <div>
                <div className="text-slate-500">Status</div>
                <StatusBadge status={String(targetProduct.status)} />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="refund-reason-input" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Audit Note / Reason
            </label>
            <input
              id="refund-reason-input"
              type="text"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="mt-1 w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onConfirm(workflow.workflowId, refundReason)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Approve & Execute</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onCancel(workflow.workflowId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Operation</span>
            </button>
          </div>
        </div>
      )}

      {/* Optional Technical Details JSON View */}
      {showTechnical && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Validated Structured Intent & Plan
          </div>
          <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 p-3 rounded-md overflow-x-auto max-h-64">
            {JSON.stringify(workflow.plan || {}, null, 2).replace(/simulate_refund/g, 'execute_refund')}
          </pre>
        </div>
      )}
    </div>
  );
}
