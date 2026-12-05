export function LoadingSpinner({ label = 'Processing...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 gap-3" role="status" aria-live="polite">
      <div className="w-40 h-1 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
        <div className="h-full w-1/3 bg-indigo-600 rounded-full nexus-loader-bar" />
      </div>
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
    </div>
  );
}
