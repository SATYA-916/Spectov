import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { APPROVED_ACTIONS, IntentPlan, IntentPlanSchema } from './schemas.js';

const MONTH_MAP: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

function extractMonth(text: string): number | undefined {
  const lower = text.toLowerCase();
  for (const [name, num] of Object.entries(MONTH_MAP)) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(lower)) {
      return num;
    }
  }
  return undefined;
}

function extractAmountThreshold(text: string): number | undefined {
  const match = text.match(/(?:above|over|greater than|more than|>)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i);
  if (match) {
    const val = Number(match[1].replace(/,/g, ''));
    if (!Number.isNaN(val) && val > 0) return val;
  }
  return undefined;
}

function extractOrderNumber(text: string): number | undefined {
  const explicitMatch = text.match(/(?:order\s*(?:id|number|no\.?)?\s*#?\s*|#)(\d{3,6})\b/i);
  if (explicitMatch) {
    const val = Number(explicitMatch[1]);
    if (!Number.isNaN(val) && val > 0) return val;
  }
  const contextualMatch = text.match(/\b(?:refund|reimburse|mark|set|update|change|cancel|ship|deliver)\b[^₹\d]*\b(1\d{3})\b/i);
  if (contextualMatch) {
    const val = Number(contextualMatch[1]);
    if (!Number.isNaN(val) && val > 0) return val;
  }
  return undefined;
}

function extractTopCount(text: string): number | undefined {
  if (/\b(three|top\s*3|3)\b/i.test(text)) return 3;
  if (/\b(five|top\s*5|5)\b/i.test(text)) return 5;
  if (/\b(ten|top\s*10|10)\b/i.test(text)) return 10;
  const numMatch = text.match(/\btop\s+(\d+)\b/i);
  if (numMatch) return Math.min(10, Math.max(1, Number(numMatch[1])));
  return undefined;
}

function deterministicInterpret(
  instruction: string,
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  previousPlan?: IntentPlan | null
): IntentPlan {
  const text = instruction.trim();
  const lower = text.toLowerCase();

  // Handle conversational follow-ups referencing previous context
  const lastAssistant = [...conversationHistory].reverse().find((m) => m.role === 'assistant')?.content || '';

  // Follow-up to failed payments scope question ("Only today." / "All")
  if (
    previousPlan &&
    previousPlan.intent === 'investigate_payments' &&
    lastAssistant.toLowerCase().includes('only today')
  ) {
    const onlyToday = /\btoday\b/i.test(lower);
    const wantsAll = /\ball\b/i.test(lower);
    if (onlyToday || wantsAll) {
      return {
        status: 'ready',
        intent: 'investigate_payments',
        workflowName: onlyToday ? "Today's Failed Payment Investigation" : 'All Failed Payments Investigation',
        entity: 'transactions',
        dynamicView: 'payment_investigation',
        assistantMessage: onlyToday
          ? "Got it. I'll filter today's failed payments and summarize the findings."
          : "Understood. I'll review all failed payments across recent transactions.",
        filters: {
          ...previousPlan.filters,
          status: 'failed',
          dateRange: onlyToday ? 'today' : 'all',
        },
        actions: ['fetch_transactions', 'calculate_statistics', 'generate_report'],
      };
    }
  }

  // Follow-up: "Now group them by reason." / "Group by gateway"
  if (
    previousPlan &&
    (previousPlan.entity === 'transactions' || previousPlan.intent === 'investigate_payments') &&
    (/\bgroup\b/i.test(lower) || /\bby reason\b/i.test(lower) || /\bby gateway\b/i.test(lower))
  ) {
    const groupBy = /\bgateway\b/i.test(lower)
      ? 'gateway'
      : /\bmethod\b/i.test(lower)
        ? 'paymentMethod'
        : 'failureReason';
    return {
      status: 'ready',
      intent: 'investigate_payments',
      workflowName: 'Grouped Payment Failure Analysis',
      entity: 'transactions',
      dynamicView: 'payment_investigation',
      assistantMessage: `I'll reuse your previous payment filter and group the records by ${
        groupBy === 'failureReason' ? 'failure reason' : groupBy
      }.`,
      filters: {
        ...previousPlan.filters,
        status: previousPlan.filters?.status || 'failed',
        groupBy,
      },
      actions: [
        'fetch_transactions',
        'group_transactions',
        'calculate_statistics',
        'generate_report',
      ],
    };
  }

  // Follow-up for missing month on sales report
  const extractedMonth = extractMonth(text);
  if (
    previousPlan &&
    previousPlan.intent === 'sales_report' &&
    lastAssistant.toLowerCase().includes('which month') &&
    extractedMonth
  ) {
    const monthLabel = new Date(2026, extractedMonth - 1, 1).toLocaleString('en-US', { month: 'long' });
    return {
      status: 'ready',
      intent: 'sales_report',
      workflowName: `${monthLabel} Sales Performance Report`,
      entity: 'sales',
      dynamicView: 'sales_report',
      assistantMessage: `I understand. I'll compile the ${monthLabel} sales report with daily revenue trends and product contributions.`,
      filters: {
        dateRange: 'month',
        month: extractedMonth,
      },
      actions: ['calculate_sales', 'calculate_statistics', 'generate_report'],
    };
  }

  // 0a. Retry failed payment ("Retry transaction TXN-90001")
  if (/\bretry\b/i.test(lower) && /\b(txn-\d+|payment|transaction)\b/i.test(lower)) {
    const txnMatch = text.match(/\b(TXN-\d+)\b/i);
    if (!txnMatch) {
      return {
        status: 'needs_clarification',
        intent: 'retry_payment',
        workflowName: 'Retry Failed Payment',
        entity: 'transactions',
        dynamicView: 'none',
        assistantMessage: 'Which transaction ID would you like me to retry?',
        clarificationQuestion: 'Provide a transaction ID such as TXN-90001.',
        filters: {},
        actions: [],
      };
    }
    const transactionId = txnMatch[1].toUpperCase();
    return {
      status: 'ready',
      intent: 'retry_payment',
      workflowName: `Retry Payment ${transactionId}`,
      entity: 'transactions',
      dynamicView: 'generic_results',
      assistantMessage: `I'll look up ${transactionId}, verify permissions, and prepare to reprocess the payment.`,
      filters: { transactionId },
      actions: ['fetch_transactions', 'retry_payment'],
    };
  }

  // 0b. Restock inventory ("Restock NX-PER-001 by 25 units", "Restock low stock products")
  if (/\b(restock|replenish|add stock)\b/i.test(lower)) {
    const skuMatch = text.match(/\b(NX-[A-Z]{3}-\d{3})\b/i);
    const qtyMatch = text.match(/\bby\s+(\d{1,3})\b|\b(\d{1,3})\s+units?\b/i);
    const restockQuantity = Number(qtyMatch?.[1] || qtyMatch?.[2] || 25);
    const sku = skuMatch ? skuMatch[1].toUpperCase() : undefined;
    return {
      status: 'ready',
      intent: 'restock_product',
      workflowName: sku ? `Restock ${sku} (+${restockQuantity})` : `Restock Low-Stock Products (+${restockQuantity})`,
      entity: 'products',
      dynamicView: 'generic_results',
      assistantMessage: sku
        ? `I'll verify stock for ${sku} and prepare to add ${restockQuantity} units.`
        : `I'll locate all low-stock products and prepare to replenish each by ${restockQuantity} units.`,
      filters: { sku, lowStockOnly: !sku, restockQuantity },
      actions: ['fetch_products', 'restock_product'],
    };
  }

  // 1. Refund intent (Demo C)
  if (/\b(refund|reimburse|reimbursement|money back|chargeback)\b/i.test(lower)) {
    const orderNumber = extractOrderNumber(text);
    if (!orderNumber) {
      return {
        status: 'needs_clarification',
        intent: 'refund_order',
        workflowName: 'Order Refund Request',
        entity: 'orders',
        dynamicView: 'none',
        assistantMessage: 'Which order number would you like me to review for a refund?',
        clarificationQuestion: 'Please provide the order number (for example, Order 1024).',
        filters: {},
        actions: [],
      };
    }
    return {
      status: 'ready',
      intent: 'refund_order',
      workflowName: `Refund for Order #${orderNumber}`,
      entity: 'orders',
      dynamicView: 'refund_execution',
      assistantMessage: `I understand. I'll look up Order #${orderNumber}, verify permissions, and prepare the refund.`,
      filters: {
        orderNumber,
        refundReason: 'Requested via NEXUS Intent Studio',
      },
      actions: ['fetch_orders', 'execute_refund'],
    };
  }

  // 2. Update order status (supports "mark order 1005 as shipped", "set 1005 to delivered", etc.)
  const isOrderStatusUpdate =
    (/\b(update|mark|set|change|move|switch)\b/i.test(lower) &&
      (/\border\b/i.test(lower) || /\b(delivered|shipped|processing|delayed|cancelled|dispatched|completed)\b/i.test(lower))) ||
    /\b(dispatch|cancel)\s+order\b/i.test(lower);

  if (isOrderStatusUpdate) {
    const orderNumber = extractOrderNumber(text);
    const rawStatusMatch = lower.match(
      /\b(delivered|completed|shipped|dispatched|processing|delayed|late|cancelled|canceled)\b/
    );
    if (!orderNumber) {
      return {
        status: 'needs_clarification',
        intent: 'update_order_status',
        workflowName: 'Update Order Status',
        entity: 'orders',
        dynamicView: 'none',
        assistantMessage: 'Which order number should I update?',
        clarificationQuestion: 'Please include the order number (for example, Order 1005).',
        filters: {},
        actions: [],
      };
    }
    const rawStatus = rawStatusMatch?.[1] || 'delivered';
    const statusNormalize: Record<string, 'processing' | 'shipped' | 'delivered' | 'delayed' | 'cancelled'> = {
      delivered: 'delivered',
      completed: 'delivered',
      shipped: 'shipped',
      dispatched: 'shipped',
      processing: 'processing',
      delayed: 'delayed',
      late: 'delayed',
      cancelled: 'cancelled',
      canceled: 'cancelled',
    };
    const newStatus = statusNormalize[rawStatus] || 'delivered';
    return {
      status: 'ready',
      intent: 'update_order_status',
      workflowName: `Update Order #${orderNumber} to ${newStatus}`,
      entity: 'orders',
      dynamicView: 'generic_results',
      assistantMessage: `I'll locate Order #${orderNumber} and prepare the status update to "${newStatus}".`,
      filters: { orderNumber, newStatus },
      actions: ['fetch_orders', 'update_order_status'],
    };
  }

  // 3. Payment investigation & gateway/method comparisons
  if (
    /\b(payment|payments|transaction|transactions|charges?|payouts?)\b/i.test(lower) ||
    /\b(fail|failed|failing|failure|failures|declined|errors?)\b/i.test(lower)
  ) {
    const hasToday = /\btoday\b/i.test(lower);
    const hasYesterday = /\byesterday\b/i.test(lower);
    const hasWeek = /\b(week|7 days)\b/i.test(lower);
    const minAmount = extractAmountThreshold(text);
    const gatewayMatch = lower.match(/\b(razorpay|stripe|payu|cashfree)\b/);
    const methodMatch = lower.match(/\b(upi|corporate card|netbanking|credit card|neft)\b/);
    const wantsMethodOrGatewayGroup = /\b(method|methods|gateway|gateways|compare|by method|by gateway|channel)\b/i.test(
      lower
    );
    const mentionsReasonOrAnalysis =
      /\b(reason|reasons|why|cause|caused|increased|spike|group|investigate|report|breakdown|diagnose|explain|analyse|analyze|compare)\b/i.test(
        lower
      );

    // Keep clarification behavior for genuinely vague "Show failed payments."
    if (
      !hasToday &&
      !hasYesterday &&
      !hasWeek &&
      !minAmount &&
      !gatewayMatch &&
      !methodMatch &&
      !mentionsReasonOrAnalysis &&
      /\b(fail|failed|failure|declined)\b/i.test(lower)
    ) {
      return {
        status: 'needs_clarification',
        intent: 'investigate_payments',
        workflowName: 'Failed Payments Inquiry',
        entity: 'transactions',
        dynamicView: 'none',
        assistantMessage: 'Sure. Would you like to see all failed payments or only today\'s?',
        clarificationQuestion: 'Reply with "Only today" or "All failed payments".',
        filters: { status: 'failed' },
        actions: ['fetch_transactions'],
      };
    }

    const isFailedOnly = /\b(fail|failed|failing|failure|failures|declined|errors?)\b/i.test(lower);
    const groupBy = /\bgateway\b/i.test(lower)
      ? 'gateway'
      : /\b(method|methods|channel|upi|card)\b/i.test(lower) || (!isFailedOnly && wantsMethodOrGatewayGroup)
        ? 'paymentMethod'
        : 'failureReason';

    const dateRange = hasToday
      ? 'today'
      : hasYesterday
        ? 'yesterday'
        : hasWeek
          ? 'last_7_days'
          : isFailedOnly && !minAmount && !gatewayMatch
            ? 'today'
            : 'all';

    return {
      status: 'ready',
      intent: 'investigate_payments',
      workflowName: minAmount
        ? `High-Value ${isFailedOnly ? 'Failed ' : ''}Transactions (> ₹${minAmount.toLocaleString('en-IN')})`
        : gatewayMatch
          ? `${gatewayMatch[1].toUpperCase()} Payment Analysis`
          : !isFailedOnly && wantsMethodOrGatewayGroup
            ? 'Payment Channel & Gateway Breakdown'
            : hasToday
              ? "Today's Failed Payment Investigation"
              : 'Payment Failure Root-Cause Investigation',
      entity: 'transactions',
      dynamicView: 'payment_investigation',
      assistantMessage: minAmount
        ? `I understand. I'll filter ${isFailedOnly ? 'failed ' : ''}transactions above ₹${minAmount.toLocaleString('en-IN')} and summarize the breakdown.`
        : `I understand. I'll review ${dateRange === 'today' ? "today's" : 'matching'} ${isFailedOnly ? 'failed ' : ''}payments and organize them by ${
            groupBy === 'gateway' ? 'payment gateway' : groupBy === 'paymentMethod' ? 'payment method' : 'failure reason'
          }.`,
      filters: {
        ...(isFailedOnly ? { status: 'failed' } : {}),
        dateRange,
        minAmount,
        ...(gatewayMatch ? { gateway: gatewayMatch[1] } : {}),
        ...(methodMatch ? { paymentMethod: methodMatch[1] } : {}),
        groupBy,
      },
      actions: ['fetch_transactions', 'group_transactions', 'calculate_statistics', 'generate_report'],
    };
  }

  // 4. Delayed orders (checked before generic products/orders so "late shipments" routes here cleanly)
  if (/\b(delay|delayed|late|overdue|behind schedule|stuck|pending shipment|late shipments?)\b/i.test(lower)) {
    return {
      status: 'ready',
      intent: 'find_delayed_orders',
      workflowName: 'Delayed Orders & Impacted Customers',
      entity: 'orders',
      dynamicView: 'delayed_orders',
      assistantMessage: "I'll search for delayed orders, identify the affected customers, and calculate delivery delays.",
      filters: { status: 'delayed' },
      actions: ['find_delayed_orders', 'calculate_statistics'],
    };
  }

  // 4b. Low stock or category products ("Show low stock products", "Which products are running low?")
  if (/\b(low[- ]stock|running low|out of stock|inventory alert|security appliances|networking hardware|cloud & licenses|compute & storage|workspace peripherals)\b/i.test(lower)) {
    const lowStockOnly = /\b(low[- ]stock|running low|out of stock|inventory alert)\b/i.test(lower);
    const categories = ['Cloud & Licenses', 'Networking Hardware', 'Security Appliances', 'Compute & Storage', 'Workspace Peripherals'];
    const matchedCat = categories.find((c) => lower.includes(c.toLowerCase()));
    return {
      status: 'ready',
      intent: 'query_products',
      workflowName: lowStockOnly ? 'Low-Stock Inventory Alert' : `${matchedCat || 'Catalog'} Products`,
      entity: 'products',
      dynamicView: 'generic_results',
      assistantMessage: lowStockOnly
        ? "I've pulled all products currently below the safety stock threshold so you can review or restock them."
        : `Here are the matching products in ${matchedCat || 'the catalog'}.`,
      filters: { lowStockOnly, ...(matchedCat ? { category: matchedCat } : {}), limit: 50 },
      actions: ['fetch_products'],
    };
  }

  // 5. Product comparison (Demo B + wider synonyms)
  if (
    /\b(compare|top|highest[- ]revenue|highest[- ]earning|best[- ]selling|earn the most|most revenue|top performers|skus?|products?)\b/i.test(
      lower
    )
  ) {
    const limit = extractTopCount(text) || 3;
    return {
      status: 'ready',
      intent: 'compare_products',
      workflowName: `Top ${limit} Product Revenue Comparison`,
      entity: 'products',
      dynamicView: 'product_comparison',
      assistantMessage: `I'll retrieve product revenue and unit volume from the catalog and compare the top ${limit} performers.`,
      filters: { limit },
      actions: ['compare_products', 'calculate_statistics'],
    };
  }

  // 6. Sales report
  if (/\b(sales|revenue)\b/i.test(lower) && /\b(report|monthly|summary|performance|november|october|december)\b/i.test(lower)) {
    const month = extractMonth(text);
    if (!month && /\bmonthly\b/i.test(lower) && !/\bthis month\b/i.test(lower)) {
      return {
        status: 'needs_clarification',
        intent: 'sales_report',
        workflowName: 'Monthly Sales Report',
        entity: 'sales',
        dynamicView: 'none',
        assistantMessage: 'Which month should I use for this report?',
        clarificationQuestion: 'Specify a month name, such as "November".',
        filters: {},
        actions: [],
      };
    }
    const targetMonth = month || new Date().getMonth() + 1;
    const monthLabel = new Date(2026, targetMonth - 1, 1).toLocaleString('en-US', { month: 'long' });
    return {
      status: 'ready',
      intent: 'sales_report',
      workflowName: `${monthLabel} Sales Performance Report`,
      entity: 'sales',
      dynamicView: 'sales_report',
      assistantMessage: `I'll aggregate settled sales transactions and product contributions for ${monthLabel} and prepare your report.`,
      filters: { dateRange: 'month', month: targetMonth },
      actions: ['calculate_sales', 'calculate_statistics', 'generate_report'],
    };
  }

  // 7. Generic customer or order lookup (supports segment, city, minAmount, customerName, status)
  if (/\b(customers?|accounts?|clients?|spenders?)\b/i.test(lower)) {
    const limit = extractTopCount(text) || 25;
    const segMatch = lower.match(/\b(enterprise|mid-market|smb)\b/);
    const cityMatch = lower.match(/\b(bengaluru|mumbai|hyderabad|pune|gurugram|chennai|ahmedabad|new delhi|kolkata|noida)\b/);
    const segment = segMatch ? (segMatch[1] === 'enterprise' ? 'Enterprise' : segMatch[1] === 'smb' ? 'SMB' : 'Mid-Market') : undefined;
    return {
      status: 'ready',
      intent: 'query_customers',
      workflowName: segment ? `${segment} Customer Accounts` : cityMatch ? `Customers in ${cityMatch[1]}` : 'Top Customer Accounts',
      entity: 'customers',
      dynamicView: 'generic_results',
      assistantMessage: `I've retrieved matching customer accounts ranked by lifetime value.`,
      filters: { ...(segment ? { segment } : {}), ...(cityMatch ? { city: cityMatch[1] } : {}), limit },
      actions: ['fetch_customers'],
    };
  }

  if (/\borders?\b/i.test(lower)) {
    const orderNumber = extractOrderNumber(text);
    const minAmount = extractAmountThreshold(text);
    const statusMatch = lower.match(/\b(delivered|shipped|processing|delayed|refunded|cancelled)\b/);
    const forMatch = text.match(/\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
    return {
      status: 'ready',
      intent: 'query_orders',
      workflowName: orderNumber
        ? `Order #${orderNumber} Lookup`
        : minAmount
          ? `Orders Above ₹${minAmount.toLocaleString('en-IN')}`
          : statusMatch
            ? `${statusMatch[1]} Orders`
            : 'Recent Orders Overview',
      entity: 'orders',
      dynamicView: 'generic_results',
      assistantMessage: orderNumber
        ? `I'll retrieve the full record for Order #${orderNumber}.`
        : `I've retrieved matching orders from the workspace.`,
      filters: {
        orderNumber,
        minAmount,
        ...(statusMatch ? { status: statusMatch[1] } : {}),
        ...(forMatch ? { customerName: forMatch[1] } : {}),
        limit: 30,
      },
      actions: ['fetch_orders', 'calculate_statistics'],
    };
  }

  // Unsupported / out-of-scope objective
  return {
    status: 'unsupported',
    intent: 'unsupported_request',
    workflowName: 'Unsupported Objective',
    entity: 'none',
    dynamicView: 'none',
    assistantMessage:
      'I can help you investigate failed payments, compare product revenue, generate monthly sales reports, track delayed orders, or process authorized refunds. Could you rephrase your objective around one of those business operations?',
    filters: {},
    actions: [],
  };
}

export async function interpretIntentWithAI(params: {
  instruction: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  previousPlan?: IntentPlan | null;
}): Promise<{ plan: IntentPlan; mode: 'gemini' | 'demo_fallback'; fallbackReason?: string }> {
  const { instruction, conversationHistory = [], previousPlan = null } = params;

  if (!env.geminiApiKey) {
    return {
      plan: deterministicInterpret(instruction, conversationHistory, previousPlan),
      mode: 'demo_fallback',
      fallbackReason: 'GEMINI_API_KEY is not configured; using validated Demo Intent Engine.',
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const systemPrompt = `You are NEXUS, an intent-native business operating system control plane.
Convert the user's natural-language business instruction into a structured JSON execution plan.
You MUST ONLY choose actions from this exact approved registry:

READ & ANALYTICS ACTIONS:
- fetch_transactions: Retrieves transactions using filters (status, dateRange, minAmount, maxAmount, orderNumber, transactionId, gateway, paymentMethod, limit).
- filter_transactions: Filters retrieved transactions by status and minAmount/maxAmount.
- group_transactions: Groups transactions by filters.groupBy ("failureReason" | "paymentMethod" | "gateway" | "status").
- fetch_orders: Retrieves orders by filters.orderNumber, filters.status, filters.minAmount, filters.customerName, or recent orders.
- fetch_products: Retrieves product catalog sorted by revenue or stock (supports filters.lowStockOnly=true, filters.sku, filters.category, filters.search, filters.limit).
- fetch_customers: Retrieves customer accounts sorted by lifetimeValue descending (supports filters.segment, filters.city, filters.search, filters.limit).
- find_delayed_orders: Finds all delayed shipments/orders and affected customer details.
- compare_products: Automatically ranks products by highest gross revenue and compares the top N (filters.limit, e.g. 3 for "top three" or "three highest-revenue"). Does NOT require product names/IDs.
- calculate_sales: Aggregates daily revenue, orders, and top contributing products for a month (filters.month 1-12, filters.dateRange="month") or window.
- calculate_statistics: Computes KPIs (totals, averages, failure rates, delay averages) from retrieved records.

REPORTING ACTIONS:
- generate_report: Compiles an executive summary report from statistics and grouped/ranked results.
- export_csv: Prepares CSV export dataset.

CONTROLLED WRITE ACTIONS (RBAC-enforced + confirmation-gated):
- update_order_status: Updates filters.orderNumber to filters.newStatus ("processing" | "shipped" | "delivered" | "delayed" | "cancelled"). Always include fetch_orders before it.
- execute_refund: Processes an order refund for filters.orderNumber. Always include fetch_orders before it.
- retry_payment: Retries a failed transaction by filters.transactionId (e.g. "TXN-90001"). Always include fetch_transactions before it.
- restock_product: Restocks inventory by filters.sku (or filters.lowStockOnly=true) by filters.restockQuantity (default 25). Always include fetch_products before it.

Rules:
1. Never invent SQL, MongoDB syntax, JavaScript, or unapproved action IDs.
2. Be calm, direct, and human-centered in assistantMessage (e.g., "I understand. I'll review today's failed payments and organize them by reason."). Never use the word "simulated" in assistantMessage or workflowName.
3. Always use one of these canonical "intent" identifiers (never free-form sentences):
   - "investigate_payments"
   - "compare_products"
   - "find_delayed_orders"
   - "sales_report"
   - "refund_order"
   - "update_order_status"
   - "retry_payment"
   - "restock_product"
   - "query_products"
   - "query_orders"
   - "query_customers"
   - "unsupported_request"
4. Understand varied natural-language synonyms across all supported capabilities:
   - "why did payments fail today" -> intent="investigate_payments", dynamicView="payment_investigation"
   - "compare payment methods" / "compare gateways" -> intent="investigate_payments", dynamicView="payment_investigation", filters={ "groupBy": "paymentMethod" | "gateway", "dateRange": "all" } (omit filters.status unless specifically asking for failed payments)
   - "show me late shipments" / "overdue orders" -> intent="find_delayed_orders", dynamicView="delayed_orders"
   - "show low stock products" -> intent="query_products", entity="products", dynamicView="generic_results", filters={ "lowStockOnly": true }, actions=["fetch_products", "calculate_statistics"]
   - "which products earn the most" -> intent="compare_products", dynamicView="product_comparison"
   - "give a refund for order 1024" -> intent="refund_order", dynamicView="refund_execution"
   - "mark order 1005 as shipped" -> intent="update_order_status", dynamicView="generic_results"
   - "retry transaction TXN-90001" -> intent="retry_payment", dynamicView="generic_results", filters={ "transactionId": "TXN-90001" }, actions=["fetch_transactions", "retry_payment"]
   - "restock NX-PER-001 by 25 units" or "restock low stock products" -> intent="restock_product", dynamicView="generic_results", actions=["fetch_products", "restock_product"]
5. Do NOT include redundant duplicate steps: use ["fetch_transactions", "group_transactions", "calculate_statistics", "generate_report"] for payment investigations (do not combine fetch_transactions and filter_transactions), and ["compare_products", "calculate_statistics"] for product comparisons (do not add fetch_products before compare_products).
6. Refund rule: If the user specifies an order number (e.g., "Refund order #1024." or "give a refund for order 1024"), ALWAYS return status="ready" immediately with intent="refund_order", actions=["fetch_orders", "execute_refund"], dynamicView="refund_execution", and filters={ "orderNumber": 1024, "refundReason": "Requested via NEXUS Intent Studio" }. Only ask for clarification if the order number is missing.
7. Product comparison rule: For "compare top/highest-revenue products" or "which products earn the most", ALWAYS return status="ready" with intent="compare_products", actions=["compare_products", "calculate_statistics"], dynamicView="product_comparison", and filters={ "limit": 3 } (or requested count).
8. Clarification rule: Only return status="needs_clarification" when a crucial scope parameter is missing (e.g., "Show failed payments" without time period or reason, "Generate a monthly sales report" without naming which month, "Retry failed payment" without transaction ID, or "Refund an order" without an order number).
9. Unsupported rule: For out-of-scope goals, return status="unsupported", intent="unsupported_request" honestly without inventing results.
10. Follow-up context rule: If previousPlan is present and the user answers your clarification (e.g., "Only today", "All", "November") or gives a follow-up (e.g., "Now group them by reason"), merge filters from previousPlan and return status="ready" with the full action pipeline.
11. Set dynamicView to:
   - "payment_investigation" for failed payments / transaction investigations / payment method comparisons
   - "product_comparison" for comparing top products by revenue
   - "sales_report" for monthly or period sales reports
   - "delayed_orders" for delayed shipments/orders
   - "refund_execution" for refunding an order
   - "generic_results" for general customer/order/product lookups, low-stock lists, order status updates, transaction retries, or inventory restocks
   - "none" ONLY if needs_clarification or unsupported.
12. Return ONLY valid JSON matching the schema:
{
  "status": "ready" | "needs_clarification" | "unsupported",
  "intent": string,
  "workflowName": string,
  "entity": "transactions" | "orders" | "products" | "customers" | "sales" | "none",
  "dynamicView": "payment_investigation" | "product_comparison" | "sales_report" | "delayed_orders" | "refund_execution" | "generic_results" | "none",
  "assistantMessage": string,
  "clarificationQuestion": string | null,
  "filters": {
    "status"?: string,
    "dateRange"?: "today" | "yesterday" | "last_7_days" | "month" | "all",
    "month"?: number,
    "minAmount"?: number,
    "maxAmount"?: number,
    "limit"?: number,
    "orderNumber"?: number,
    "transactionId"?: string,
    "sku"?: string,
    "restockQuantity"?: number,
    "lowStockOnly"?: boolean,
    "gateway"?: string,
    "paymentMethod"?: string,
    "segment"?: string,
    "city"?: string,
    "customerName"?: string,
    "newStatus"?: "processing" | "shipped" | "delivered" | "delayed" | "cancelled",
    "refundReason"?: string,
    "groupBy"?: "failureReason" | "paymentMethod" | "gateway" | "status" | "category",
    "category"?: string,
    "search"?: string
  },
  "actions": Array<ApprovedActionId>
}`;

    const contextText = JSON.stringify({
      previousPlan,
      recentConversation: conversationHistory.slice(-6),
      currentInstruction: instruction,
      currentDate: new Date().toISOString().slice(0, 10),
    });

    const response = await ai.models.generateContent({
      model: env.geminiModel,
      contents: contextText,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });

    const rawText = response.text?.trim() || '';
    const parsedJson = JSON.parse(rawText);
    const validated = IntentPlanSchema.parse(parsedJson);

    // Normalize canonical intent identifiers and low-stock hints from model output
    if (validated.actions.includes('retry_payment')) {
      validated.intent = 'retry_payment';
    } else if (validated.actions.includes('restock_product')) {
      validated.intent = 'restock_product';
    } else if (validated.actions.includes('execute_refund')) {
      validated.intent = 'refund_order';
    } else if (validated.actions.includes('update_order_status')) {
      validated.intent = 'update_order_status';
    } else if (validated.entity === 'products' && validated.actions.includes('fetch_products')) {
      validated.intent = 'query_products';
      if (/\b(low[- ]stock|out of stock|reorder)\b/i.test(instruction)) {
        validated.filters.lowStockOnly = true;
      }
    } else if (validated.entity === 'customers' && validated.actions.includes('fetch_customers')) {
      validated.intent = 'query_customers';
    } else if (validated.entity === 'orders' && validated.actions.includes('fetch_orders')) {
      validated.intent = 'query_orders';
    } else if (validated.actions.includes('group_transactions') && /\b(payment\s*methods?|gateways?)\b/i.test(instruction) && !/\bfail/i.test(instruction)) {
      delete validated.filters.status;
    }

    return { plan: validated, mode: 'gemini' };
  } catch (err) {
    console.warn('[NEXUS AI] Gemini call failed or returned invalid schema, falling back to deterministic engine:', err);
    return {
      plan: deterministicInterpret(instruction, conversationHistory, previousPlan),
      mode: 'demo_fallback',
      fallbackReason: 'Gemini API unavailable or returned invalid schema; routed safely through Demo Intent Engine.',
    };
  }
}
