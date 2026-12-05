export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="7" fill="#0F172A" />
        <path
          d="M9 22V10L16 17.5L23 10V22"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="17.5" r="2.1" fill="#6366F1" />
      </svg>
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            NEXUS
          </div>
          <div className="text-[10px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            WebIntentOS
          </div>
        </div>
      )}
    </div>
  );
}
