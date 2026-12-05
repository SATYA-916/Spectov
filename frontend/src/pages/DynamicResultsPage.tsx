import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, ArrowLeft } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import { WorkflowExecution } from '../types';
import { DynamicDashboardRenderer } from '../components/dashboard/DynamicDashboardRenderer';
import { EmptyState } from '../components/shared/EmptyState';

export function DynamicResultsPage() {
  const { activeWorkflow, setActiveWorkflow, runObjective } = useWorkspace();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const workflowIdParam = searchParams.get('workflowId');

  useEffect(() => {
    if (workflowIdParam && activeWorkflow?.workflowId !== workflowIdParam) {
      apiRequest<{ workflow: WorkflowExecution }>(`/workflows/${encodeURIComponent(workflowIdParam)}`)
        .then((res) => setActiveWorkflow(res.workflow))
        .catch(() => {});
    }
  }, [workflowIdParam, activeWorkflow?.workflowId, setActiveWorkflow]);

  if (!activeWorkflow || activeWorkflow.dynamicView === 'none') {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Dynamic Results</h1>
        <EmptyState
          icon={BarChart3}
          title="No active dynamic dashboard"
          description="Run an instruction in Intent Studio or select a completed workflow from History to render its adaptive workspace."
          action={
            <button
              type="button"
              onClick={() => navigate('/studio')}
              className="px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
            >
              Go to Intent Studio
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/studio')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Intent Studio</span>
        </button>
        <span className="text-xs font-mono text-slate-400">{activeWorkflow.workflowId}</span>
      </div>

      <DynamicDashboardRenderer
        workflow={activeWorkflow}
        onRetryRefundAsManager={() => runObjective(activeWorkflow.instruction, true)}
      />
    </div>
  );
}
