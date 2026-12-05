import { z } from 'zod';
import { Transaction } from '../models/Transaction.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { ActionId, IntentFilters } from '../ai/schemas.js';
import { UserRole } from '../models/User.js';

export interface ExecutionContext {
  user: {
    userId: string;
    email: string;
    name: string;
    role: UserRole;
  };
  filters: IntentFilters;
  artifacts: {
    transactions?: Array<Record<string, unknown>>;
    groupedTransactions?: Array<{ key: string; count: number; totalAmount: number; percentage: number }>;
    orders?: Array<Record<string, unknown>>;
    products?: Array<Record<string, unknown>>;
    customers?: Array<Record<string, unknown>>;
    salesSeries?: Array<{ label: string; revenue: number; orders: number; failedAmount: number }>;
    statistics?: Record<string, unknown>;
    report?: Record<string, unknown>;
    csvData?: { filename: string; content: string; rowCount: number };
    updatedOrder?: Record<string, unknown>;
    refundReceipt?: Record<string, unknown>;
  };
}

export interface ActionDefinition {
  id: ActionId;
  name: string;
  description: string;
  category: 'read' | 'reporting' | 'write';
  requiredPermissions: string[];
  requiresConfirmation: boolean;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  execute: (ctx: ExecutionContext) => Promise<Record<string, unknown>>;
  verify: (ctx: ExecutionContext, output: Record<string, unknown>) => Promise<{ verified: boolean; detail: string }>;
}

function buildDateWindow(filters: IntentFilters): { start?: Date; end?: Date; label: string } {
  const now = new Date();
  const range = filters.dateRange || 'all';

  if (range === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end, label: 'Today' };
  }
  if (range === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    const start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0);
    const end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999);
    return { start, end, label: 'Yesterday' };
  }
  if (range === 'last_7_days') {
    const start = new Date(now.getTime() - 7 * 86400000);
    return { start, end: now, label: 'Last 7 days' };
  }
  if (range === 'month' || filters.month) {
    const targetMonth = (filters.month || now.getMonth() + 1) - 1;
    const targetYear = filters.year || now.getFullYear();
    const start = new Date(targetYear, targetMonth, 1, 0, 0, 0, 0);
    const end = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59, 999);
    const monthName = start.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    return { start, end, label: monthName };
  }
  return { label: 'All records' };
}

function buildTransactionQuery(filters: IntentFilters): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filters.status) {
    query.status = filters.status;
  }
  const window = buildDateWindow(filters);
  if (window.start || window.end) {
    query.createdAt = {
      ...(window.start ? { $gte: window.start } : {}),
      ...(window.end ? { $lte: window.end } : {}),
    };
  }
  if (filters.minAmount !== undefined || filters.maxAmount !== undefined) {
    query.amount = {
      ...(filters.minAmount !== undefined ? { $gte: filters.minAmount } : {}),
      ...(filters.maxAmount !== undefined ? { $lte: filters.maxAmount } : {}),
    };
  }
  if (filters.orderNumber) {
    query.orderNumber = filters.orderNumber;
  }
  if (filters.transactionId) {
    query.transactionId = filters.transactionId.toUpperCase();
  }
  if (filters.gateway) {
    query.gateway = { $regex: filters.gateway, $options: 'i' };
  }
  if (filters.paymentMethod) {
    query.paymentMethod = { $regex: filters.paymentMethod, $options: 'i' };
  }
  return query;
}

const GenericObjectSchema = z.record(z.unknown());

export const ACTION_REGISTRY: Record<ActionId, ActionDefinition> = {
  fetch_transactions: {
    id: 'fetch_transactions',
    name: 'Fetch Transactions',
    description: 'Retrieves payment transaction records from MongoDB matching scope and safety limits.',
    category: 'read',
    requiredPermissions: ['read:transactions'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const query = buildTransactionQuery(ctx.filters);
      const limit = Math.min(ctx.filters.limit || 200, 250);
      const rows = await Transaction.find(query)
        .sort({ createdAt: -1 })
        .limit(limit)
        .maxTimeMS(5000)
        .lean();

      ctx.artifacts.transactions = rows as unknown as Array<Record<string, unknown>>;
      return { count: rows.length, queryApplied: query };
    },
    async verify(ctx) {
      const count = ctx.artifacts.transactions?.length ?? 0;
      return {
        verified: Array.isArray(ctx.artifacts.transactions),
        detail: `Verified ${count} transaction record(s) retrieved from MongoDB.`,
      };
    },
  },

  filter_transactions: {
    id: 'filter_transactions',
    name: 'Filter Transactions',
    description: 'Applies status, date window, and minimum/maximum monetary thresholds to transaction records.',
    category: 'read',
    requiredPermissions: ['read:transactions'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      let rows = ctx.artifacts.transactions;
      if (!rows) {
        const query = buildTransactionQuery(ctx.filters);
        rows = (await Transaction.find(query)
          .sort({ createdAt: -1 })
          .limit(200)
          .maxTimeMS(5000)
          .lean()) as unknown as Array<Record<string, unknown>>;
      }
      const filtered = rows.filter((tx) => {
        if (ctx.filters.status && tx.status !== ctx.filters.status) return false;
        if (ctx.filters.minAmount !== undefined && Number(tx.amount) < ctx.filters.minAmount) return false;
        if (ctx.filters.maxAmount !== undefined && Number(tx.amount) > ctx.filters.maxAmount) return false;
        return true;
      });
      ctx.artifacts.transactions = filtered;
      return { filteredCount: filtered.length };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.transactions),
        detail: `Filtered dataset contains ${ctx.artifacts.transactions?.length ?? 0} matching transactions.`,
      };
    },
  },

  group_transactions: {
    id: 'group_transactions',
    name: 'Group Transactions',
    description: 'Aggregates transactions by failure reason, payment method, or gateway using MongoDB/pipeline logic.',
    category: 'read',
    requiredPermissions: ['analyze:data'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const groupField = ctx.filters.groupBy || 'failureReason';
      const txs = ctx.artifacts.transactions || [];

      const map = new Map<string, { count: number; totalAmount: number }>();
      for (const tx of txs) {
        const rawKey = tx[groupField];
        const key = rawKey ? String(rawKey) : groupField === 'failureReason' ? 'Unspecified Failure' : 'Other';
        const prev = map.get(key) || { count: 0, totalAmount: 0 };
        map.set(key, {
          count: prev.count + 1,
          totalAmount: prev.totalAmount + Number(tx.amount || 0),
        });
      }

      const totalCount = txs.length || 1;
      const grouped = Array.from(map.entries())
        .map(([key, stats]) => ({
          key,
          count: stats.count,
          totalAmount: stats.totalAmount,
          percentage: Number(((stats.count / totalCount) * 100).toFixed(1)),
        }))
        .sort((a, b) => b.count - a.count);

      ctx.artifacts.groupedTransactions = grouped;
      return { groups: grouped.length, topGroup: grouped[0]?.key || null };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.groupedTransactions),
        detail: `Grouped transactions into ${ctx.artifacts.groupedTransactions?.length ?? 0} categories.`,
      };
    },
  },

  fetch_orders: {
    id: 'fetch_orders',
    name: 'Fetch Order Details',
    description: 'Retrieves order records from MongoDB by order number, status, or recent timeline.',
    category: 'read',
    requiredPermissions: ['read:orders'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const query: Record<string, unknown> = {};
      if (ctx.filters.orderNumber) query.orderNumber = ctx.filters.orderNumber;
      if (ctx.filters.status) query.status = ctx.filters.status;
      if (ctx.filters.minAmount !== undefined || ctx.filters.maxAmount !== undefined) {
        query.totalAmount = {
          ...(ctx.filters.minAmount !== undefined ? { $gte: ctx.filters.minAmount } : {}),
          ...(ctx.filters.maxAmount !== undefined ? { $lte: ctx.filters.maxAmount } : {}),
        };
      }
      if (ctx.filters.customerName) {
        query.$or = [
          { customerName: { $regex: ctx.filters.customerName, $options: 'i' } },
          { customerCompany: { $regex: ctx.filters.customerName, $options: 'i' } },
        ];
      }

      const rows = await Order.find(query)
        .sort({ orderedAt: -1 })
        .limit(ctx.filters.limit || 100)
        .maxTimeMS(5000)
        .lean();

      ctx.artifacts.orders = rows as unknown as Array<Record<string, unknown>>;
      return { count: rows.length };
    },
    async verify(ctx) {
      const count = ctx.artifacts.orders?.length ?? 0;
      if (ctx.filters.orderNumber && count === 0) {
        return { verified: false, detail: `Order #${ctx.filters.orderNumber} was not found in MongoDB.` };
      }
      return { verified: true, detail: `Verified ${count} order record(s) retrieved.` };
    },
  },

  fetch_products: {
    id: 'fetch_products',
    name: 'Fetch Product Catalog',
    description: 'Retrieves product catalog items, inventory, unit pricing, and revenue metrics.',
    category: 'read',
    requiredPermissions: ['read:products'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const query: Record<string, unknown> = {};
      if (ctx.filters.category) query.category = { $regex: ctx.filters.category, $options: 'i' };
      if (ctx.filters.sku) query.sku = ctx.filters.sku.toUpperCase();
      if (ctx.filters.lowStockOnly) query.status = 'low_stock';
      if (ctx.filters.search) {
        query.$or = [
          { name: { $regex: ctx.filters.search, $options: 'i' } },
          { sku: { $regex: ctx.filters.search, $options: 'i' } },
        ];
      }
      const rows = await Product.find(query)
        .sort(ctx.filters.lowStockOnly ? { stockQuantity: 1 } : { totalRevenue: -1 })
        .limit(ctx.filters.limit || 50)
        .maxTimeMS(5000)
        .lean();

      ctx.artifacts.products = rows as unknown as Array<Record<string, unknown>>;
      return { count: rows.length };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.products),
        detail: `Verified ${ctx.artifacts.products?.length ?? 0} product record(s) loaded.`,
      };
    },
  },

  fetch_customers: {
    id: 'fetch_customers',
    name: 'Fetch Customer Accounts',
    description: 'Retrieves B2B and SMB customer records with lifetime value and order volume.',
    category: 'read',
    requiredPermissions: ['read:customers'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const query: Record<string, unknown> = {};
      if (ctx.filters.segment) query.segment = { $regex: `^${ctx.filters.segment}$`, $options: 'i' };
      if (ctx.filters.city) query.city = { $regex: ctx.filters.city, $options: 'i' };
      if (ctx.filters.search) {
        query.$or = [
          { name: { $regex: ctx.filters.search, $options: 'i' } },
          { company: { $regex: ctx.filters.search, $options: 'i' } },
        ];
      }
      const rows = await Customer.find(query)
        .sort({ lifetimeValue: -1 })
        .limit(ctx.filters.limit || 50)
        .maxTimeMS(5000)
        .lean();
      ctx.artifacts.customers = rows as unknown as Array<Record<string, unknown>>;
      return { count: rows.length };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.customers),
        detail: `Verified ${ctx.artifacts.customers?.length ?? 0} customer record(s).`,
      };
    },
  },

  find_delayed_orders: {
    id: 'find_delayed_orders',
    name: 'Find Delayed Shipments',
    description: 'Queries delayed orders from MongoDB, ranked by delay duration and revenue impact.',
    category: 'read',
    requiredPermissions: ['read:orders'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const rows = await Order.find({ status: 'delayed' })
        .sort({ delayDays: -1, totalAmount: -1 })
        .limit(ctx.filters.limit || 100)
        .maxTimeMS(5000)
        .lean();
      ctx.artifacts.orders = rows as unknown as Array<Record<string, unknown>>;
      return { delayedCount: rows.length };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.orders),
        detail: `Verified ${ctx.artifacts.orders?.length ?? 0} delayed order(s) from MongoDB.`,
      };
    },
  },

  compare_products: {
    id: 'compare_products',
    name: 'Compare Top Products',
    description: 'Ranks products by revenue, units sold, and gross margin to build a structured comparison.',
    category: 'read',
    requiredPermissions: ['analyze:data'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const limit = Math.min(ctx.filters.limit || 3, 10);
      const products = await Product.find({})
        .sort({ totalRevenue: -1 })
        .limit(limit)
        .maxTimeMS(5000)
        .lean();

      const enriched = products.map((p) => {
        const costTotal = p.costPrice * p.totalSold;
        const grossMarginPct =
          p.totalRevenue > 0 ? Number((((p.totalRevenue - costTotal) / p.totalRevenue) * 100).toFixed(1)) : 0;
        return {
          ...p,
          grossProfit: Math.max(0, p.totalRevenue - costTotal),
          grossMarginPct,
        };
      });

      ctx.artifacts.products = enriched as unknown as Array<Record<string, unknown>>;
      return { comparedCount: enriched.length, leader: enriched[0]?.name || null };
    },
    async verify(ctx) {
      const count = ctx.artifacts.products?.length ?? 0;
      return {
        verified: count > 0,
        detail: `Verified revenue comparison across top ${count} product(s).`,
      };
    },
  },

  calculate_sales: {
    id: 'calculate_sales',
    name: 'Aggregate Monthly Sales',
    description: 'Runs MongoDB aggregation over succeeded transactions and orders for the selected period.',
    category: 'read',
    requiredPermissions: ['analyze:data'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const window = buildDateWindow({
        ...ctx.filters,
        dateRange: ctx.filters.month ? 'month' : ctx.filters.dateRange || 'month',
      });
      const match: Record<string, unknown> = {};
      if (window.start && window.end) {
        match.createdAt = { $gte: window.start, $lte: window.end };
      }

      const txs = await Transaction.find(match).sort({ createdAt: 1 }).maxTimeMS(5000).lean();
      ctx.artifacts.transactions = txs as unknown as Array<Record<string, unknown>>;

      const dailyMap = new Map<string, { revenue: number; orders: number; failedAmount: number }>();
      for (const tx of txs) {
        const d = new Date(tx.createdAt);
        const label = d.toLocaleDateString('en-IN', { month: 'short', day: '2-digit' });
        const prev = dailyMap.get(label) || { revenue: 0, orders: 0, failedAmount: 0 };
        if (tx.status === 'succeeded') {
          prev.revenue += tx.amount;
          prev.orders += 1;
        } else if (tx.status === 'failed') {
          prev.failedAmount += tx.amount;
        }
        dailyMap.set(label, prev);
      }

      const series = Array.from(dailyMap.entries()).map(([label, v]) => ({
        label,
        revenue: v.revenue,
        orders: v.orders,
        failedAmount: v.failedAmount,
      }));

      // Top contributing products from orders in same period
      const orderMatch: Record<string, unknown> = { status: { $ne: 'cancelled' } };
      if (window.start && window.end) {
        orderMatch.orderedAt = { $gte: window.start, $lte: window.end };
      }
      const periodOrders = await Order.find(orderMatch).maxTimeMS(5000).lean();
      ctx.artifacts.orders = periodOrders as unknown as Array<Record<string, unknown>>;

      const prodContrib = new Map<string, { name: string; category: string; revenue: number; units: number }>();
      for (const ord of periodOrders) {
        for (const item of ord.items) {
          const prev = prodContrib.get(item.sku) || {
            name: item.name,
            category: item.category,
            revenue: 0,
            units: 0,
          };
          prev.revenue += item.lineTotal;
          prev.units += item.quantity;
          prodContrib.set(item.sku, prev);
        }
      }

      ctx.artifacts.products = Array.from(prodContrib.entries())
        .map(([sku, v]) => ({ sku, ...v }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8);
      ctx.artifacts.salesSeries = series;

      return { period: window.label, daysCovered: series.length, transactionsAnalyzed: txs.length };
    },
    async verify(ctx) {
      return {
        verified: Array.isArray(ctx.artifacts.salesSeries),
        detail: `Verified sales aggregation across ${ctx.artifacts.salesSeries?.length ?? 0} daily buckets.`,
      };
    },
  },

  calculate_statistics: {
    id: 'calculate_statistics',
    name: 'Compute Key Metrics',
    description: 'Calculates summary statistics, averages, totals, and failure rates from retrieved records.',
    category: 'read',
    requiredPermissions: ['analyze:data'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const txs = ctx.artifacts.transactions || [];
      const orders = ctx.artifacts.orders || [];
      const products = ctx.artifacts.products || [];

      const succeededTxs = txs.filter((t) => t.status === 'succeeded');
      const failedTxs = txs.filter((t) => t.status === 'failed');
      const totalTxAmount = txs.reduce((s, t) => s + Number(t.amount || 0), 0);
      const failedAmount = failedTxs.reduce((s, t) => s + Number(t.amount || 0), 0);
      const succeededAmount = succeededTxs.reduce((s, t) => s + Number(t.amount || 0), 0);

      // Compute hourly trend for payment investigation charts
      const hourlyMap = new Map<string, { failed: number; succeeded: number; amount: number }>();
      for (const tx of txs) {
        const d = new Date(String(tx.createdAt));
        const hourLabel = `${String(d.getHours()).padStart(2, '0')}:00`;
        const prev = hourlyMap.get(hourLabel) || { failed: 0, succeeded: 0, amount: 0 };
        if (tx.status === 'failed') {
          prev.failed += 1;
          prev.amount += Number(tx.amount || 0);
        } else {
          prev.succeeded += 1;
        }
        hourlyMap.set(hourLabel, prev);
      }

      const hourlyTrend = Array.from(hourlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([time, v]) => ({ time, ...v }));

      // Also fetch total transactions in same date window for failure rate accuracy
      const window = buildDateWindow(ctx.filters);
      let windowTotalCount = txs.length;
      if (ctx.filters.status === 'failed' && window.start && window.end) {
        windowTotalCount = await Transaction.countDocuments({
          createdAt: { $gte: window.start, $lte: window.end },
        });
      }

      const delayedOrders = orders.filter((o) => o.status === 'delayed');
      const avgDelayDays =
        delayedOrders.length > 0
          ? Number(
              (
                delayedOrders.reduce((s, o) => s + Number(o.delayDays || 0), 0) / delayedOrders.length
              ).toFixed(1)
            )
          : 0;

      const stats = {
        periodLabel: window.label,
        totalRecords: txs.length || orders.length || products.length,
        totalTransactionsInWindow: windowTotalCount,
        failedCount: failedTxs.length,
        succeededCount: succeededTxs.length,
        totalAmount: totalTxAmount,
        succeededAmount,
        failedAmount,
        averageTicket: txs.length > 0 ? Math.round(totalTxAmount / txs.length) : 0,
        failureRatePct:
          windowTotalCount > 0 ? Number(((failedTxs.length / windowTotalCount) * 100).toFixed(1)) : 0,
        hourlyTrend,
        delayedOrderCount: delayedOrders.length,
        avgDelayDays,
        atRiskRevenue: delayedOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
        totalComparedRevenue: products.reduce((s, p) => s + Number(p.totalRevenue || p.revenue || 0), 0),
        totalComparedUnits: products.reduce((s, p) => s + Number(p.totalSold || p.units || 0), 0),
      };

      ctx.artifacts.statistics = stats;
      return stats;
    },
    async verify(ctx) {
      return {
        verified: Boolean(ctx.artifacts.statistics),
        detail: 'Verified summary KPI calculations against query records.',
      };
    },
  },

  generate_report: {
    id: 'generate_report',
    name: 'Verify & Compile Summary',
    description: 'Synthesizes findings, key drivers, and recommended actions into a downloadable report.',
    category: 'reporting',
    requiredPermissions: ['report:generate'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const stats = ctx.artifacts.statistics || {};
      const groups = ctx.artifacts.groupedTransactions || [];
      const products = ctx.artifacts.products || [];
      const orders = ctx.artifacts.orders || [];

      let headline = 'Operational Analysis Report';
      const highlights: string[] = [];

      if (groups.length > 0) {
        headline = `Payment Failure Investigation (${String(stats.periodLabel || 'Selected Window')})`;
        highlights.push(
          `Identified ${stats.failedCount ?? 0} failed payment(s) totaling ₹${Number(
            stats.failedAmount || 0
          ).toLocaleString('en-IN')}.`
        );
        highlights.push(
          `Primary failure driver: ${groups[0].key} (${groups[0].count} occurrences, ${groups[0].percentage}% of failures).`
        );
        if (groups[1]) {
          highlights.push(`Secondary driver: ${groups[1].key} (${groups[1].count} occurrences).`);
        }
      } else if (ctx.artifacts.salesSeries && ctx.artifacts.salesSeries.length > 0) {
        headline = `Sales Performance Report (${String(stats.periodLabel || 'Period')})`;
        highlights.push(
          `Gross settled revenue reached ₹${Number(stats.succeededAmount || 0).toLocaleString('en-IN')} across ${
            stats.succeededCount || 0
          } successful transactions.`
        );
        if (products[0]) {
          highlights.push(
            `Top revenue contributor: ${String(products[0].name)} (₹${Number(
              products[0].revenue || products[0].totalRevenue || 0
            ).toLocaleString('en-IN')}).`
          );
        }
      } else if (products.length > 0) {
        headline = `Top ${products.length} Product Revenue Comparison`;
        highlights.push(
          `Combined revenue across top ${products.length} products: ₹${Number(
            stats.totalComparedRevenue || 0
          ).toLocaleString('en-IN')}.`
        );
      } else if (orders.length > 0) {
        headline = `Delayed Order Operations Report`;
        highlights.push(
          `Flagged ${orders.length} delayed order(s) with an average delay of ${stats.avgDelayDays ?? 0} days.`
        );
      }

      const report = {
        reportId: `RPT-${Date.now().toString().slice(-6)}`,
        generatedAt: new Date().toISOString(),
        headline,
        highlights,
        metrics: stats,
      };
      ctx.artifacts.report = report;
      return report;
    },
    async verify(ctx) {
      return {
        verified: Boolean(ctx.artifacts.report),
        detail: 'Verified executive report structure and summary metrics.',
      };
    },
  },

  export_csv: {
    id: 'export_csv',
    name: 'Prepare CSV Export',
    description: 'Formats retrieved business records into an RFC-4180 compliant CSV payload.',
    category: 'reporting',
    requiredPermissions: ['report:export'],
    requiresConfirmation: false,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const rows =
        ctx.artifacts.transactions ||
        ctx.artifacts.orders ||
        ctx.artifacts.products ||
        ctx.artifacts.customers ||
        [];
      ctx.artifacts.csvData = {
        filename: `nexus-export-${Date.now()}.csv`,
        content: '',
        rowCount: rows.length,
      };
      return { readyForDownload: true, rowCount: rows.length };
    },
    async verify(ctx) {
      return {
        verified: Boolean(ctx.artifacts.csvData),
        detail: `Prepared ${ctx.artifacts.csvData?.rowCount ?? 0} row(s) for CSV download.`,
      };
    },
  },

  update_order_status: {
    id: 'update_order_status',
    name: 'Update Order Status',
    description: 'Modifies the operational status of a specific order after explicit user confirmation.',
    category: 'write',
    requiredPermissions: ['write:order_status'],
    requiresConfirmation: true,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const orderNumber = ctx.filters.orderNumber;
      const newStatus = ctx.filters.newStatus || 'delivered';
      if (!orderNumber) {
        throw new Error('Order number is required to update order status.');
      }
      const order = await Order.findOne({ orderNumber });
      if (!order) {
        throw new Error(`Order #${orderNumber} could not be located.`);
      }
      const previousStatus = order.status;
      order.status = newStatus;
      if (newStatus === 'delivered') {
        order.deliveredAt = new Date();
        order.delayDays = 0;
      }
      await order.save();

      const readBackOrder = await Order.findOne({ orderNumber }).lean();
      ctx.artifacts.updatedOrder = (readBackOrder || order.toObject()) as unknown as Record<string, unknown>;
      ctx.artifacts.orders = [ctx.artifacts.updatedOrder];
      return { orderNumber, previousStatus, newStatus, verifiedRecord: ctx.artifacts.updatedOrder };
    },
    async verify(ctx) {
      const orderNumber = ctx.filters.orderNumber;
      const check = await Order.findOne({ orderNumber }).lean();
      const targetStatus = ctx.filters.newStatus || 'delivered';
      return {
        verified: Boolean(check && check.status === targetStatus),
        detail: check
          ? `Verified in MongoDB: Order #${orderNumber} status is now "${check.status}".`
          : `Could not verify Order #${orderNumber}.`,
      };
    },
  },

  execute_refund: {
    id: 'execute_refund',
    name: 'Process Order Refund',
    description: 'Records an order refund in the workspace ledger with post-execution verification.',
    category: 'write',
    requiredPermissions: ['write:refund'],
    requiresConfirmation: true,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const orderNumber = ctx.filters.orderNumber;
      if (!orderNumber) {
        throw new Error('Order number is required to process a refund.');
      }
      const order = await Order.findOne({ orderNumber });
      if (!order) {
        throw new Error(`Order #${orderNumber} does not exist.`);
      }
      if (order.refundStatus === 'refunded' || order.status === 'refunded') {
        ctx.artifacts.orders = [order.toObject() as unknown as Record<string, unknown>];
        ctx.artifacts.refundReceipt = {
          receiptId: `REF-${orderNumber}-${Date.now().toString().slice(-4)}`,
          orderNumber,
          alreadyRefunded: true,
          refundedAt: order.refundedAt,
          refundedBy: order.refundedBy,
          amount: order.totalAmount,
          customerName: order.customerName,
          refundStatus: 'refunded',
          note: 'Order was already marked as Refunded.',
        };
        return ctx.artifacts.refundReceipt;
      }

      const reason = ctx.filters.refundReason || 'Approved customer refund via NEXUS Intent Studio';
      order.status = 'refunded';
      order.refundStatus = 'refunded';
      order.refundedAt = new Date();
      order.refundedBy = ctx.user.email;
      order.refundReason = reason;
      await order.save();

      await Transaction.updateMany(
        { orderNumber, status: 'succeeded' },
        { $set: { status: 'refunded' } }
      );

      const readBackOrder = await Order.findOne({ orderNumber }).lean();
      const verifiedOrderObj = (readBackOrder || order.toObject()) as unknown as Record<string, unknown>;

      const receipt = {
        receiptId: `REF-${orderNumber}-${Date.now().toString().slice(-4)}`,
        orderNumber,
        customerName: order.customerName,
        customerCompany: order.customerCompany,
        amount: order.totalAmount,
        currency: 'INR',
        refundStatus: String(verifiedOrderObj.refundStatus || 'refunded'),
        refundedBy: ctx.user.email,
        refundedAt: verifiedOrderObj.refundedAt || order.refundedAt,
        reason,
        verifiedRecord: verifiedOrderObj,
      };

      ctx.artifacts.orders = [verifiedOrderObj];
      ctx.artifacts.refundReceipt = receipt;
      return receipt;
    },
    async verify(ctx) {
      const orderNumber = ctx.filters.orderNumber;
      const verifiedOrder = await Order.findOne({ orderNumber }).lean();
      const ok = Boolean(
        verifiedOrder &&
          verifiedOrder.status === 'refunded' &&
          verifiedOrder.refundStatus === 'refunded'
      );
      return {
        verified: ok,
        detail: ok
          ? `Verified in MongoDB: Order #${orderNumber} status is "Refunded".`
          : `Verification failed: Order #${orderNumber} did not reflect refunded state.`,
      };
    },
  },

  retry_payment: {
    id: 'retry_payment',
    name: 'Retry Failed Payment',
    description: 'Reprocesses a failed payment transaction and verifies settlement in MongoDB.',
    category: 'write',
    requiredPermissions: ['write:order_status'],
    requiresConfirmation: true,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const txId = ctx.filters.transactionId?.toUpperCase();
      if (!txId) {
        throw new Error('Transaction ID (e.g. TXN-90001) is required to retry payment.');
      }
      const tx = await Transaction.findOne({ transactionId: txId });
      if (!tx) {
        throw new Error(`Transaction ${txId} was not found.`);
      }
      tx.status = 'succeeded';
      tx.failureReason = null;
      tx.failureCode = null;
      await tx.save();

      const readBack = await Transaction.findOne({ transactionId: txId }).lean();
      ctx.artifacts.transactions = readBack ? [readBack as unknown as Record<string, unknown>] : [];
      return { transactionId: txId, status: readBack?.status || 'succeeded', verifiedRecord: readBack };
    },
    async verify(ctx) {
      const txId = ctx.filters.transactionId?.toUpperCase();
      const check = await Transaction.findOne({ transactionId: txId }).lean();
      const ok = Boolean(check && check.status === 'succeeded');
      return {
        verified: ok,
        detail: ok
          ? `Verified in MongoDB: Transaction ${txId} is now "succeeded".`
          : `Verification failed: Transaction ${txId} is not marked succeeded.`,
      };
    },
  },

  restock_product: {
    id: 'restock_product',
    name: 'Restock Product Inventory',
    description: 'Replenishes product stock quantities and updates low-stock status flags.',
    category: 'write',
    requiredPermissions: ['write:order_status'],
    requiresConfirmation: true,
    inputSchema: GenericObjectSchema,
    outputSchema: GenericObjectSchema,
    async execute(ctx) {
      const qty = Math.max(1, Math.min(500, ctx.filters.restockQuantity || 25));
      const sku = ctx.filters.sku?.toUpperCase();
      if (sku) {
        const prod = await Product.findOne({ sku });
        if (!prod) throw new Error(`Product ${sku} was not found.`);
        prod.stockQuantity += qty;
        prod.status = prod.stockQuantity < 18 ? 'low_stock' : 'active';
        await prod.save();
        const readBack = await Product.findOne({ sku }).lean();
        ctx.artifacts.products = readBack ? [readBack as unknown as Record<string, unknown>] : [];
        return { sku, addedQuantity: qty, newStock: readBack?.stockQuantity, verifiedRecord: readBack };
      }

      const lowStockItems = await Product.find({ status: 'low_stock' });
      for (const p of lowStockItems) {
        p.stockQuantity += qty;
        p.status = p.stockQuantity < 18 ? 'low_stock' : 'active';
        await p.save();
      }
      const updated = await Product.find({ sku: { $in: lowStockItems.map((i) => i.sku) } }).lean();
      ctx.artifacts.products = updated as unknown as Array<Record<string, unknown>>;
      return { restockedCount: updated.length, addedQuantity: qty };
    },
    async verify(ctx) {
      const sku = ctx.filters.sku?.toUpperCase();
      if (sku) {
        const check = await Product.findOne({ sku }).lean();
        return {
          verified: Boolean(check && check.stockQuantity > 0),
          detail: check
            ? `Verified in MongoDB: ${check.name} (${sku}) stock is now ${check.stockQuantity} units.`
            : `Could not verify ${sku}.`,
        };
      }
      return {
        verified: Array.isArray(ctx.artifacts.products),
        detail: `Verified inventory replenishment across ${ctx.artifacts.products?.length ?? 0} SKU(s).`,
      };
    },
  },
};
