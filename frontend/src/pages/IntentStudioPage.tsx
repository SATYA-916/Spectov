import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Maximize2, RotateCcw, MessageSquare, AlertCircle, TerminalSquare, ArrowUpRight, Layers } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { IntentCommandBar } from '../components/intent/IntentCommandBar';
import { ExecutionStages } from '../components/intent/ExecutionStages';
import { PlanPreview } from '../components/intent/PlanPreview';
import { DynamicDashboardRenderer } from '../components/dashboard/DynamicDashboardRenderer';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';

const QUICK_TESTS = [
  "Investigate today's failed payments and generate a report showing the main failure reasons.",
  'Compare the three highest-revenue products.',
  'Refund order #1024.',
  'Show failed transactions above ₹10,000.',
  'Show failed payments.',
];

export function IntentStudioPage() {
  const {
    activeWorkflow,
    draftInstruction,
    draftNonce,
    setDraftInstruction,
    conversationHistory,
    isRunning,
    errorMessage,
    runObjective,
    confirmPendingWorkflow,
    cancelPendingWorkflow,
    resetConversation,
  } = useWorkspace();
  const navigate = useNavigate();

  useEffect(() => {
    if (draftInstruction) {
      const timer = setTimeout(() => setDraftInstruction(''), 300);
      return () => clearTimeout(timer);
    }
  }, [draftInstruction, draftNonce, setDraftInstruction]);

  return (
    <div className="space-y-6">
      {/* Top Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Intent Studio
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Describe your goal in plain language. NEXUS plans the shortest safe workflow, checks your role, and updates the workspace around your task.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {conversationHistory.length > 0 && (
            <button
              type="button"
              onClick={resetConversation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Context</span>
            </button>
          )}
          {activeWorkflow && activeWorkflow.dynamicView !== 'none' && (
            <button
              type="button"
              onClick={() => navigate('/results')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white dark:bg-indigo-600 rounded-md hover:opacity-90"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Full Dynamic View</span>
            </button>
          )}
        </div>
      </div>

      {/* Natural-Language Command Bar */}
      <IntentCommandBar
        onSubmit={(text) => runObjective(text, false)}
        isLoading={isRunning}
        initialValue={draftInstruction}
        initialNonce={draftNonce}
        suggestedPrompts={QUICK_TESTS}
        placeholder="Enter an instruction or follow up on your previous task (e.g., 'Now group them by reason')..."
      />

      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {isRunning && <LoadingSpinner label="Interpreting intent, validating permissions, and executing workflow..." />}

      {/* Conversational Thread (Context-Aware Assistant) */}
      {Array.isArray(conversationHistory) && conversationHistory.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Assistant Conversation Context</span>
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {conversationHistory.map((msg, idx) => (
              <div
                key={idx}
                className={`text-[13px] px-3 py-2 rounded-md ${
                  msg.role === 'user'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium'
                    : 'bg-indigo-50/70 dark:bg-indigo-950/40 text-slate-800 dark:text-slate-200 border border-indigo-100 dark:border-indigo-900'
                }`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mr-2">
                  {msg.role === 'user' ? 'You' : 'NEXUS'}
                </span>
                {msg.content}
              </div>
            ))}
          </div>

          {activeWorkflow?.status === 'needs_clarification' && activeWorkflow.clarificationQuestion && (
            <div className="text-xs text-indigo-700 dark:text-indigo-300 pt-1">
              Tip: {activeWorkflow.clarificationQuestion}
            </div>
          )}
        </div>
      )}

      {/* Pipeline Stages + Plan Inspection */}
      {activeWorkflow ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 min-w-0">
              <ExecutionStages stages={Array.isArray(activeWorkflow.stages) ? activeWorkflow.stages : []} />
            </div>
            <div className="lg:col-span-7 min-w-0">
              <PlanPreview
                workflow={activeWorkflow}
                onConfirm={confirmPendingWorkflow}
                onCancel={cancelPendingWorkflow}
                isProcessing={isRunning}
              />
            </div>
          </div>

          {/* Workspace State Adaptation Banner */}
          {activeWorkflow.status === 'completed' && activeWorkflow.dynamicView !== 'none' && (
            <div className="bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
                <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>
                  Workspace adapted to <strong>{activeWorkflow.dynamicView.replace(/_/g, ' ')}</strong> using verified application state.
                </span>
              </div>
              {(activeWorkflow.intentType === 'refund_order' || activeWorkflow.intentType === 'update_order_status') && (
                <button
                  type="button"
                  onClick={() => navigate('/explorer')}
                  className="inline-flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
                >
                  <span>Verify updated order in Data Explorer</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Dynamic UI Transformation */}
          <DynamicDashboardRenderer
            workflow={activeWorkflow}
            onRetryRefundAsManager={() => runObjective(activeWorkflow.instruction, true)}
          />
        </div>
      ) : (
        !isRunning && (
          <EmptyState
            icon={TerminalSquare}
            title="What would you like to get done?"
            description="Type a goal above or pick a quick example. NEXUS will outline the steps, check permissions, run the task, and reshape the workspace for you."
          />
        )
      )}
    </div>
  );
}
