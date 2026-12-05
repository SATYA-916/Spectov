import React from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'accent' | 'danger' | 'success' | 'warning';
}

const TONE_VALUE: Record<string, string> = {
  default: 'text-slate-900 dark:text-slate-100',
  accent: 'text-indigo-600 dark:text-indigo-400',
  danger: 'text-rose-600 dark:text-rose-400',
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
};

export function MetricCard({ label, value, hint, tone = 'default' }: MetricCardProps) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3.5">
      <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-1 text-xl font-semibold tracking-tight tabular-nums ${TONE_VALUE[tone]}`}>
        {value}
      </div>
      {hint && <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  );
}
