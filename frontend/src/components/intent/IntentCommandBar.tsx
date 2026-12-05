import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';

interface IntentCommandBarProps {
  onSubmit: (instruction: string) => void;
  isLoading?: boolean;
  placeholder?: string;
  initialValue?: string;
  initialNonce?: number;
  suggestedPrompts?: string[];
  compact?: boolean;
}

export function IntentCommandBar({
  onSubmit,
  isLoading = false,
  placeholder = 'Describe a task, ask a question, or tell NEXUS what you need...',
  initialValue = '',
  initialNonce = 0,
  suggestedPrompts = [],
  compact = false,
}: IntentCommandBarProps) {
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (initialValue) {
      setValue(initialValue);
    }
  }, [initialValue, initialNonce]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || isLoading) return;
    onSubmit(trimmed);
  }

  return (
    <div className="w-full">
      <form onSubmit={handleSubmit} className="relative">
        <label htmlFor="nexus-intent-input" className="sr-only">
          Describe your business objective
        </label>
        <div
          className={`flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-500/15 transition-all ${
            compact ? 'px-3 py-2' : 'px-4 py-3'
          }`}
        >
          <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mr-3" aria-hidden="true" />
          <input
            id="nexus-intent-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            disabled={isLoading}
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isLoading || !value.trim()}
            className="ml-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Executing</span>
              </>
            ) : (
              <>
                <span>Execute</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </form>

      {suggestedPrompts.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Suggested:</span>
          {suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isLoading}
              onClick={() => {
                setValue(prompt);
                onSubmit(prompt);
              }}
              className="text-left text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
