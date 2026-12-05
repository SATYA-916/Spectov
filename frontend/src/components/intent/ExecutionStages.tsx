import { CheckCircle2, Circle, AlertTriangle, XCircle, Clock } from 'lucide-react';
import { ExecutionStage } from '../../types';

export function ExecutionStages({ stages }: { stages: ExecutionStage[] }) {
  if (!stages || stages.length === 0) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
        Execution Pipeline
      </div>
      <ol className="space-y-3">
        {stages.map((stage, index) => {
          const Icon =
            stage.status === 'completed'
              ? CheckCircle2
              : stage.status === 'blocked'
                ? AlertTriangle
                : stage.status === 'failed'
                  ? XCircle
                  : stage.status === 'in_progress'
                    ? Clock
                    : Circle;

          const iconColor =
            stage.status === 'completed'
              ? 'text-emerald-600'
              : stage.status === 'blocked'
                ? 'text-amber-600'
                : stage.status === 'failed'
                  ? 'text-rose-600'
                  : stage.status === 'in_progress'
                    ? 'text-indigo-600'
                    : 'text-slate-300 dark:text-slate-600';

          return (
            <li key={stage.key} className="flex items-start gap-3">
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
                    {index + 1}. {stage.label}
                  </span>
                  <span className="text-[11px] capitalize text-slate-500">{stage.status.replace('_', ' ')}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{stage.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
