import { ShieldX, CheckCircle2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WorkflowExecution } from '../../types';
import { StatusBadge } from '../shared/StatusBadge';
import { formatINR, formatDateTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

export function RefundExecutionView({
  workflow,
  onRetryAsManager,
}: {
  workflow: WorkflowExecution;
  onRetryAsManager?: () => void;
}) {
  const { user, switchDemoRole } = useAuth();
  const receipt = workflow.results?.refundReceipt as Record<string, unknown> | null | undefined;
  const order = workflow.results?.orders?.[0] as Record<string, unknown> | undefined;

  if (workflow.status === 'rejected') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 shrink-0">
            <ShieldX className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-600">
              Permission Check Rejected
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Refund Operation Blocked for {workflow.userRole} Role
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">{workflow.assistantMessage}</p>
          </div>
        </div>

        {order && (
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-md p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-slate-500">Order</div>
              <div className="font-mono font-semibold">#{String(order.orderNumber)}</div>
            </div>
            <div>
              <div className="text-slate-500">Customer</div>
              <div className="font-medium">{String(order.customerName)}</div>
            </div>
            <div>
              <div className="text-slate-500">Order Value</div>
              <div className="font-semibold tabular-nums">{formatINR(Number(order.totalAmount))}</div>
            </div>
            <div>
              <div className="text-slate-500">Audit Status</div>
              <StatusBadge status="REJECTED" />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs text-slate-500">
            This blocked attempt has been recorded in the{' '}
            <Link to="/audit" className="text-indigo-600 hover:underline font-medium">
              Audit Trail
            </Link>
            .
          </span>

          {user?.role === 'ANALYST' && (
            <button
              type="button"
              onClick={async () => {
                await switchDemoRole('MANAGER');
                if (onRetryAsManager) onRetryAsManager();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
            >
              <span>Switch Demo Role to Manager & Retry</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (receipt) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Verified Refund
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Order #{String(receipt.orderNumber)} Refunded
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Order state verified in workspace database.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-md p-4 text-xs">
          <div>
            <div className="text-slate-500">Receipt ID</div>
            <div className="font-mono font-medium mt-0.5">{String(receipt.receiptId || `REF-${String(receipt.orderNumber)}`)}</div>
          </div>
          <div>
            <div className="text-slate-500">Customer</div>
            <div className="font-medium mt-0.5">{String(receipt.customerName)}</div>
          </div>
          <div>
            <div className="text-slate-500">Refunded Amount</div>
            <div className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
              {formatINR(Number(receipt.amount))}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Approved By</div>
            <div className="font-medium mt-0.5">{String(receipt.refundedBy)}</div>
          </div>
          <div>
            <div className="text-slate-500">Timestamp</div>
            <div className="mt-0.5">{formatDateTime(String(receipt.refundedAt))}</div>
          </div>
          <div>
            <div className="text-slate-500">Order State</div>
            <div className="mt-0.5">
              <StatusBadge status="refunded" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
