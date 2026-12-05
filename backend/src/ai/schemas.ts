import { z } from 'zod';

export const APPROVED_ACTIONS = [
  'fetch_transactions',
  'filter_transactions',
  'group_transactions',
  'fetch_orders',
  'fetch_products',
  'fetch_customers',
  'find_delayed_orders',
  'compare_products',
  'calculate_sales',
  'calculate_statistics',
  'generate_report',
  'export_csv',
  'update_order_status',
  'execute_refund',
  'retry_payment',
  'restock_product',
] as const;

export type ActionId = (typeof APPROVED_ACTIONS)[number];

export const IntentFiltersSchema = z.object({
  status: z.string().optional(),
  dateRange: z.enum(['today', 'yesterday', 'last_7_days', 'month', 'all']).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2020).max(2035).optional(),
  minAmount: z.number().min(0).optional(),
  maxAmount: z.number().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  orderNumber: z.number().int().positive().optional(),
  transactionId: z.string().optional(),
  sku: z.string().optional(),
  restockQuantity: z.number().int().min(1).max(1000).optional(),
  lowStockOnly: z.boolean().optional(),
  gateway: z.string().optional(),
  paymentMethod: z.string().optional(),
  segment: z.string().optional(),
  city: z.string().optional(),
  customerName: z.string().optional(),
  newStatus: z.enum(['processing', 'shipped', 'delivered', 'delayed', 'cancelled']).optional(),
  refundReason: z.string().optional(),
  groupBy: z.enum(['failureReason', 'paymentMethod', 'gateway', 'status', 'category']).optional(),
  category: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.string().optional(),
});

export type IntentFilters = z.infer<typeof IntentFiltersSchema>;

export const IntentPlanSchema = z.object({
  status: z.enum(['ready', 'needs_clarification', 'unsupported']),
  intent: z.string().min(2),
  workflowName: z.string().min(2),
  entity: z.enum(['transactions', 'orders', 'products', 'customers', 'sales', 'none']),
  dynamicView: z.enum([
    'payment_investigation',
    'product_comparison',
    'sales_report',
    'delayed_orders',
    'refund_execution',
    'generic_results',
    'none',
  ]),
  assistantMessage: z.string().min(4),
  clarificationQuestion: z.string().nullable().optional(),
  filters: IntentFiltersSchema.default({}),
  actions: z.array(z.enum(APPROVED_ACTIONS)).default([]),
});

export type IntentPlan = z.infer<typeof IntentPlanSchema>;

export const InterpretRequestSchema = z.object({
  instruction: z.string().trim().min(2, 'Please describe what you want NEXUS to do.').max(600),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .max(12)
    .optional(),
  previousPlan: IntentPlanSchema.optional().nullable(),
  autoExecute: z.boolean().optional(),
});
