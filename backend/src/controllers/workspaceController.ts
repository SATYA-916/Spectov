import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { Transaction } from '../models/Transaction.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { WorkflowExecution } from '../models/WorkflowExecution.js';
import { env } from '../config/env.js';

export async function getWorkspaceOverview(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const [
    todayFailedTxs,
    todayTotalTxs,
    succeededAgg,
    delayedOrderCount,
    totalOrders,
    totalProducts,
    totalCustomers,
    recentWorkflows,
    recentTransactions,
  ] = await Promise.all([
    Transaction.find({ status: 'failed', createdAt: { $gte: startOfToday } }).lean(),
    Transaction.countDocuments({ createdAt: { $gte: startOfToday } }),
    Transaction.aggregate([
      { $match: { status: 'succeeded' } },
      { $group: { _id: null, revenue: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    Order.countDocuments({ status: 'delayed' }),
    Order.countDocuments(),
    Product.countDocuments(),
    Customer.countDocuments(),
    WorkflowExecution.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .select('workflowId workflowName instruction status dynamicView actionCount userRole mode createdAt')
      .lean(),
    Transaction.find({})
      .sort({ createdAt: -1 })
      .limit(6)
      .select('transactionId orderNumber customerName amount status failureReason paymentMethod createdAt')
      .lean(),
  ]);

  const todayFailedAmount = todayFailedTxs.reduce((sum, tx) => sum + tx.amount, 0);
  const grossSettledRevenue = succeededAgg[0]?.revenue || 0;

  res.json({
    statistics: {
      todayFailedCount: todayFailedTxs.length,
      todayFailedAmount,
      todayTotalTransactions: todayTotalTxs,
      grossSettledRevenue,
      delayedOrderCount,
      totalOrders,
      totalProducts,
      totalCustomers,
    },
    recentWorkflows,
    recentActivity: recentTransactions,
    aiEngine: {
      geminiConfigured: Boolean(env.geminiApiKey),
      modeLabel: env.geminiApiKey ? 'Model Assist Configured' : 'Deterministic Intent Engine',
      model: env.geminiModel,
    },
  });
}
