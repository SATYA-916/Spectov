import React, { createContext, useContext, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { WorkflowExecution } from '../types';
import { apiRequest } from '../lib/api';

interface ToastNotice {
  id: number;
  message: string;
}

interface WorkspaceContextValue {
  activeWorkflow: WorkflowExecution | null;
  setActiveWorkflow: (wf: WorkflowExecution | null) => void;
  draftInstruction: string;
  draftNonce: number;
  setDraftInstruction: (text: string) => void;
  previousPlan: Record<string, unknown> | null;
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
  isRunning: boolean;
  errorMessage: string | null;
  clearError: () => void;
  toast: ToastNotice | null;
  showToast: (message: string) => void;
  dismissToast: () => void;
  runObjective: (instruction: string, resetContext?: boolean) => Promise<WorkflowExecution | null>;
  confirmPendingWorkflow: (workflowId: string, refundReason?: string) => Promise<WorkflowExecution | null>;
  cancelPendingWorkflow: (workflowId: string) => Promise<void>;
  resetConversation: () => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowExecution | null>(null);
  const [draftInstruction, setDraftInstructionState] = useState('');
  const [draftNonce, setDraftNonce] = useState(0);
  const [previousPlan, setPreviousPlan] = useState<Record<string, unknown> | null>(null);
  const [conversationHistory, setConversationHistory] = useState<
    Array<{ role: 'user' | 'assistant'; content: string }>
  >([]);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [darkMode, setDarkMode] = useState(false);

  const setDraftInstruction = useCallback((text: string) => {
    setDraftInstructionState(text);
    setDraftNonce((n) => n + 1);
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = useCallback((message: string) => {
    const id = Date.now();
    setToast({ id, message });
    setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 3500);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return next;
    });
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const resetConversation = useCallback(() => {
    setConversationHistory([]);
    setPreviousPlan(null);
    setErrorMessage(null);
  }, []);

  const invalidateAppQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['workspace-overview'] });
    queryClient.invalidateQueries({ queryKey: ['workflows'] });
    queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    queryClient.invalidateQueries({ queryKey: ['data-explorer'] });
  }, [queryClient]);

  const runObjective = useCallback(
    async (instruction: string, resetContext = false): Promise<WorkflowExecution | null> => {
      setIsRunning(true);
      setErrorMessage(null);
      try {
        const historyToSend = resetContext ? [] : conversationHistory;
        const planToSend = resetContext ? null : previousPlan;

        const res = await apiRequest<{
          workflow: WorkflowExecution;
          interpretedPlan: Record<string, unknown>;
        }>('/intent/run', {
          method: 'POST',
          body: JSON.stringify({
            instruction,
            conversationHistory: historyToSend,
            previousPlan: planToSend,
          }),
        });

        setActiveWorkflow(res.workflow);
        setPreviousPlan(res.interpretedPlan);
        setConversationHistory(res.workflow.conversationContext || []);
        invalidateAppQueries();
        return res.workflow;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not execute objective.';
        setErrorMessage(msg);
        return null;
      } finally {
        setIsRunning(false);
      }
    },
    [conversationHistory, previousPlan, invalidateAppQueries]
  );

  const confirmPendingWorkflow = useCallback(
    async (workflowId: string, refundReason?: string): Promise<WorkflowExecution | null> => {
      setIsRunning(true);
      setErrorMessage(null);
      try {
        const res = await apiRequest<{ workflow: WorkflowExecution }>('/intent/confirm', {
          method: 'POST',
          body: JSON.stringify({ workflowId, refundReason }),
        });
        setActiveWorkflow(res.workflow);
        invalidateAppQueries();
        return res.workflow;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to confirm operation.';
        setErrorMessage(msg);
        return null;
      } finally {
        setIsRunning(false);
      }
    },
    [invalidateAppQueries]
  );

  const cancelPendingWorkflow = useCallback(
    async (workflowId: string) => {
      setIsRunning(true);
      try {
        const res = await apiRequest<{ workflow: WorkflowExecution }>('/intent/cancel', {
          method: 'POST',
          body: JSON.stringify({ workflowId }),
        });
        setActiveWorkflow(res.workflow);
        invalidateAppQueries();
      } finally {
        setIsRunning(false);
      }
    },
    [invalidateAppQueries]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        activeWorkflow,
        setActiveWorkflow,
        draftInstruction,
        draftNonce,
        setDraftInstruction,
        previousPlan,
        conversationHistory,
        isRunning,
        errorMessage,
        clearError,
        toast,
        showToast,
        dismissToast,
        runObjective,
        confirmPendingWorkflow,
        cancelPendingWorkflow,
        resetConversation,
        darkMode,
        toggleDarkMode,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
