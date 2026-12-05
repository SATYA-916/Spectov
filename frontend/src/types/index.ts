export type UserRole = 'ADMIN' | 'MANAGER' | 'ANALYST';

export interface RoleCapabilities {
  label: string;
  description: string;
  permissions: string[];
  restricted: string[];
}

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  department?: string;
  workspaceName: string;
  capabilities?: RoleCapabilities;
}

export type DynamicViewType =
  | 'payment_investigation'
  | 'product_comparison'
  | 'sales_report'
  | 'delayed_orders'
  | 'refund_execution'
  | 'generic_results'
  | 'none';

export interface ExecutionStage {
  key: string;
  label: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'blocked';
  detail: string;
  timestamp: string;
}

export interface PlannedStep {
  order: number;
  actionId: string;
  name: string;
  description: string;
  category: 'read' | 'reporting' | 'write';
  requiredPermissions: string[];
  requiresConfirmation: boolean;
  permitted: boolean;
}

export interface WorkflowExecution {
  workflowId: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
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
  dynamicView: DynamicViewType;
  plan: {
    intent?: string;
    workflowName?: string;
    entity?: string;
    filters?: Record<string, unknown>;
    steps?: PlannedStep[];
    requiresConfirmation?: boolean;
    hasPermissionBlock?: boolean;
  };
  stages: ExecutionStage[];
  results: {
    transactions?: Array<Record<string, unknown>>;
    groupedTransactions?: Array<{ key: string; count: number; totalAmount: number; percentage: number }>;
    orders?: Array<Record<string, unknown>>;
    products?: Array<Record<string, unknown>>;
    customers?: Array<Record<string, unknown>>;
    salesSeries?: Array<{ label: string; revenue: number; orders: number; failedAmount: number }>;
    statistics?: Record<string, unknown>;
    report?: {
      reportId: string;
      generatedAt: string;
      headline: string;
      highlights: string[];
      metrics: Record<string, unknown>;
    } | null;
    refundReceipt?: Record<string, unknown> | null;
    updatedOrder?: Record<string, unknown> | null;
    blockedAction?: string;
    requiredPermissions?: string[];
  };
  summary: string;
  actionCount: number;
  executionTimeMs: number;
  conversationContext: Array<{ role: 'user' | 'assistant'; content: string }>;
  createdAt: string;
  completedAt?: string | null;
}

export interface AuditLogEntry {
  auditId: string;
  workflowId: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  instruction: string;
  intent: string;
  actionIds: string[];
  decision: 'ALLOWED' | 'REJECTED' | 'CONFIRMED' | 'FAILED' | 'CANCELLED' | 'VERIFIED' | 'CLARIFICATION';
  reason: string;
  targetResource?: string | null;
  verificationStatus: 'VERIFIED' | 'NOT_APPLICABLE' | 'FAILED';
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface WorkspaceOverviewData {
  statistics: {
    todayFailedCount: number;
    todayFailedAmount: number;
    todayTotalTransactions: number;
    grossSettledRevenue: number;
    delayedOrderCount: number;
    totalOrders: number;
    totalProducts: number;
    totalCustomers: number;
  };
  recentWorkflows: Array<{
    workflowId: string;
    workflowName: string;
    instruction: string;
    status: string;
    dynamicView: DynamicViewType;
    actionCount: number;
    userRole: UserRole;
    mode: 'gemini' | 'demo_fallback';
    createdAt: string;
  }>;
  recentActivity: Array<{
    transactionId: string;
    orderNumber: number;
    customerName: string;
    amount: number;
    status: string;
    failureReason?: string | null;
    paymentMethod: string;
    createdAt: string;
  }>;
  aiEngine: {
    geminiConfigured: boolean;
    modeLabel: string;
    model: string;
  };
}
