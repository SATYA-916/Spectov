import mongoose, { Schema, Document } from 'mongoose';

export interface IExecutionStage {
  key: string;
  label: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'blocked';
  detail: string;
  timestamp: Date;
}

export interface IWorkflowExecution extends Document {
  workflowId: string;
  userId: string;
  userEmail: string;
  userRole: 'ADMIN' | 'MANAGER' | 'ANALYST';
  instruction: string;
  workflowName: string;
  intentType: string;
  mode: 'gemini' | 'demo_fallback';
  status:
    | 'planned'
    | 'awaiting_confirmation'
    | 'completed'
    | 'rejected'
    | 'failed'
    | 'cancelled'
    | 'needs_clarification';
  assistantMessage: string;
  clarificationQuestion?: string | null;
  dynamicView:
    | 'payment_investigation'
    | 'product_comparison'
    | 'sales_report'
    | 'delayed_orders'
    | 'refund_execution'
    | 'generic_results'
    | 'none';
  plan: Record<string, unknown>;
  stages: IExecutionStage[];
  results: Record<string, unknown>;
  summary: string;
  actionCount: number;
  executionTimeMs: number;
  conversationContext: Array<{ role: 'user' | 'assistant'; content: string }>;
  createdAt: Date;
  completedAt?: Date | null;
}

const StageSchema = new Schema<IExecutionStage>(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'failed', 'blocked'],
      required: true,
    },
    detail: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const WorkflowExecutionSchema = new Schema<IWorkflowExecution>(
  {
    workflowId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, required: true },
    userRole: { type: String, enum: ['ADMIN', 'MANAGER', 'ANALYST'], required: true },
    instruction: { type: String, required: true },
    workflowName: { type: String, required: true },
    intentType: { type: String, required: true, index: true },
    mode: { type: String, enum: ['gemini', 'demo_fallback'], required: true },
    status: {
      type: String,
      enum: [
        'planned',
        'awaiting_confirmation',
        'completed',
        'rejected',
        'failed',
        'cancelled',
        'needs_clarification',
      ],
      required: true,
      index: true,
    },
    assistantMessage: { type: String, required: true },
    clarificationQuestion: { type: String, default: null },
    dynamicView: {
      type: String,
      enum: [
        'payment_investigation',
        'product_comparison',
        'sales_report',
        'delayed_orders',
        'refund_execution',
        'generic_results',
        'none',
      ],
      default: 'none',
    },
    plan: { type: Schema.Types.Mixed, default: {} },
    stages: { type: [StageSchema], default: [] },
    results: { type: Schema.Types.Mixed, default: {} },
    summary: { type: String, default: '' },
    actionCount: { type: Number, default: 0 },
    executionTimeMs: { type: Number, default: 0 },
    conversationContext: {
      type: [
        {
          role: { type: String, enum: ['user', 'assistant'] },
          content: String,
        },
      ],
      default: [],
    },
    createdAt: { type: Date, default: Date.now, index: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: false }
);

export const WorkflowExecution = mongoose.model<IWorkflowExecution>(
  'WorkflowExecution',
  WorkflowExecutionSchema
);
