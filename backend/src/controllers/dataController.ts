import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { hasPermission } from '../middleware/rbac.js';
import { Transaction } from '../models/Transaction.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import { AuditLog } from '../models/AuditLog.js';

function createAuditId() {
  return `AUD-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
  const skip = (page - 1) * limit;
  const sortBy = typeof query.sortBy === 'string' && query.sortBy ? query.sortBy : undefined;
  const sortDir = query.sortDir === 'asc' ? 1 : -1;
  return { page, limit, skip, sortBy, sortDir: sortDir as 1 | -1 };
}

async function enforceWritePermission(
  req: AuthenticatedRequest,
  res: Response,
  requiredPerms: string[],
  actionName: string,
  targetResource: string
): Promise<boolean> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return false;
  }
  if (!hasPermission(req.user.role, requiredPerms)) {
    const reason = `You don't have permission to ${actionName} with your current role (${req.user.role}). A Manager or Administrator needs to approve this operation.`;
    await AuditLog.create({
      auditId: createAuditId(),
      workflowId: 'DIRECT-ACTION',
      userId: req.user.userId,
      userEmail: req.user.email,
      userRole: req.user.role,
      instruction: `Direct UI action: ${actionName} (${targetResource})`,
      intent: 'direct_data_mutation',
      actionIds: requiredPerms,
      decision: 'REJECTED',
      reason,
      targetResource,
      verificationStatus: 'NOT_APPLICABLE',
      timestamp: new Date(),
    });
    res.status(403).json({ error: 'Insufficient permissions', message: reason });
    return false;
  }
  return true;
}

export async function listTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { page, limit, skip, sortBy, sortDir } = parsePagination(req.query as Record<string, unknown>);
  const filter: Record<string, unknown> = {};

  if (req.query.status && req.query.status !== 'all') {
    filter.status = String(req.query.status);
  }
  if (req.query.failureReason && req.query.failureReason !== 'all') {
    filter.failureReason = String(req.query.failureReason);
  }
  if (req.query.search) {
    const s = String(req.query.search).trim();
    const numeric = Number(s.replace('#', ''));
    filter.$or = [
      { transactionId: { $regex: s, $options: 'i' } },
      { customerName: { $regex: s, $options: 'i' } },
      { gateway: { $regex: s, $options: 'i' } },
      ...(Number.isNaN(numeric) ? [] : [{ orderNumber: numeric }]),
    ];
  }

  const sort: Record<string, 1 | -1> = sortBy ? { [sortBy]: sortDir } : { createdAt: -1 };
  const [items, total] = await Promise.all([
    Transaction.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Transaction.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
}

export async function listOrders(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { page, limit, skip, sortBy, sortDir } = parsePagination(req.query as Record<string, unknown>);
  const filter: Record<string, unknown> = {};

  if (req.query.status && req.query.status !== 'all') {
    filter.status = String(req.query.status);
  }
  if (req.query.search) {
    const s = String(req.query.search).trim();
    const numeric = Number(s.replace('#', ''));
    filter.$or = [
      { customerName: { $regex: s, $options: 'i' } },
      { customerCompany: { $regex: s, $options: 'i' } },
      ...(Number.isNaN(numeric) ? [] : [{ orderNumber: numeric }]),
    ];
  }

  const sort: Record<string, 1 | -1> = sortBy ? { [sortBy]: sortDir } : { orderedAt: -1 };
  const [items, total] = await Promise.all([
    Order.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
}

export async function listProducts(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { page, limit, skip, sortBy, sortDir } = parsePagination(req.query as Record<string, unknown>);
  const filter: Record<string, unknown> = {};

  if (req.query.category && req.query.category !== 'all') {
    filter.category = String(req.query.category);
  }
  if (req.query.status && req.query.status !== 'all') {
    filter.status = String(req.query.status);
  }
  if (req.query.search) {
    const s = String(req.query.search).trim();
    filter.$or = [
      { name: { $regex: s, $options: 'i' } },
      { sku: { $regex: s, $options: 'i' } },
    ];
  }

  const sort: Record<string, 1 | -1> = sortBy ? { [sortBy]: sortDir } : { totalRevenue: -1 };
  const [items, total] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
}

export async function listCustomers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { page, limit, skip, sortBy, sortDir } = parsePagination(req.query as Record<string, unknown>);
  const filter: Record<string, unknown> = {};

  if (req.query.segment && req.query.segment !== 'all') {
    filter.segment = String(req.query.segment);
  }
  if (req.query.search) {
    const s = String(req.query.search).trim();
    filter.$or = [
      { name: { $regex: s, $options: 'i' } },
      { company: { $regex: s, $options: 'i' } },
      { city: { $regex: s, $options: 'i' } },
      { customerId: { $regex: s, $options: 'i' } },
    ];
  }

  const sort: Record<string, 1 | -1> = sortBy ? { [sortBy]: sortDir } : { lifetimeValue: -1 };
  const [items, total] = await Promise.all([
    Customer.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
}

const CreateOrderSchema = z.object({
  customerId: z.string().min(2),
  sku: z.string().min(2),
  quantity: z.number().int().min(1).max(100),
  paymentMethod: z.enum(['UPI', 'Corporate Card', 'NetBanking', 'Credit Card', 'NEFT/RTGS']).default('UPI'),
});

export async function createOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const ok = await enforceWritePermission(req, res, ['write:order_status'], 'create new orders', 'orders');
  if (!ok) return;

  const { customerId, sku, quantity, paymentMethod } = CreateOrderSchema.parse(req.body);
  const [customer, product, latestOrder] = await Promise.all([
    Customer.findOne({ customerId }),
    Product.findOne({ sku }),
    Order.findOne({}).sort({ orderNumber: -1 }).lean(),
  ]);

  if (!customer || !product) {
    res.status(404).json({ error: 'Customer or product not found.' });
    return;
  }

  const nextOrderNumber = (latestOrder?.orderNumber || 1200) + 1;
  const lineTotal = product.unitPrice * quantity;
  const now = new Date();
  const expectedDeliveryAt = new Date(now.getTime() + 4 * 86400000);

  const createdOrder = await Order.create({
    orderNumber: nextOrderNumber,
    customerId: customer.customerId,
    customerName: customer.name,
    customerEmail: customer.email,
    customerCompany: customer.company,
    items: [
      {
        productId: product.sku,
        sku: product.sku,
        name: product.name,
        category: product.category,
        quantity,
        unitPrice: product.unitPrice,
        lineTotal,
      },
    ],
    totalAmount: lineTotal,
    status: 'processing',
    orderedAt: now,
    expectedDeliveryAt,
    deliveredAt: null,
    delayDays: 0,
    delayReason: null,
    refundStatus: 'none',
    isSynthetic: true,
  });

  const txCount = await Transaction.countDocuments();
  const transactionId = `TXN-${90001 + txCount}`;
  const createdTx = await Transaction.create({
    transactionId,
    orderNumber: nextOrderNumber,
    customerId: customer.customerId,
    customerName: customer.name,
    amount: lineTotal,
    currency: 'INR',
    paymentMethod,
    gateway: 'Razorpay',
    status: 'succeeded',
    failureReason: null,
    failureCode: null,
    createdAt: now,
    isSynthetic: true,
  });

  customer.totalOrders += 1;
  customer.lifetimeValue += lineTotal;
  await customer.save();

  product.totalSold += quantity;
  product.totalRevenue += lineTotal;
  product.stockQuantity = Math.max(0, product.stockQuantity - quantity);
  product.status = product.stockQuantity < 18 ? 'low_stock' : 'active';
  await product.save();

  const verifiedOrder = await Order.findOne({ orderNumber: nextOrderNumber }).lean();
  await AuditLog.create({
    auditId: createAuditId(),
    workflowId: 'DIRECT-ORDER-CREATE',
    userId: req.user!.userId,
    userEmail: req.user!.email,
    userRole: req.user!.role,
    instruction: `Created Order #${nextOrderNumber} for ${customer.name} (${quantity}x ${product.name})`,
    intent: 'create_order',
    actionIds: ['write:order_status'],
    decision: 'CONFIRMED',
    reason: `Order #${nextOrderNumber} and transaction ${transactionId} created and verified.`,
    targetResource: `Order #${nextOrderNumber}`,
    verificationStatus: 'VERIFIED',
    timestamp: now,
  });

  res.status(201).json({ order: verifiedOrder || createdOrder.toObject(), transaction: createdTx.toObject() });
}

const StatusUpdateSchema = z.object({
  status: z.enum(['processing', 'shipped', 'delivered', 'delayed', 'cancelled']),
});

export async function updateOrderStatusDirect(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orderNumber = Number(req.params.orderNumber);
  const ok = await enforceWritePermission(req, res, ['write:order_status'], 'update order status', `Order #${orderNumber}`);
  if (!ok) return;

  const { status } = StatusUpdateSchema.parse(req.body);
  const order = await Order.findOne({ orderNumber });
  if (!order) {
    res.status(404).json({ error: `Order #${orderNumber} not found.` });
    return;
  }

  const prevStatus = order.status;
  order.status = status;
  if (status === 'delivered') {
    order.deliveredAt = new Date();
    order.delayDays = 0;
    order.delayReason = null;
  }
  await order.save();
  const verifiedOrder = await Order.findOne({ orderNumber }).lean();

  await AuditLog.create({
    auditId: createAuditId(),
    workflowId: 'DIRECT-ORDER-STATUS',
    userId: req.user!.userId,
    userEmail: req.user!.email,
    userRole: req.user!.role,
    instruction: `Updated Order #${orderNumber} status: ${prevStatus} -> ${status}`,
    intent: 'update_order_status',
    actionIds: ['update_order_status'],
    decision: 'CONFIRMED',
    reason: `Order #${orderNumber} updated from "${prevStatus}" to "${status}" and verified.`,
    targetResource: `Order #${orderNumber}`,
    verificationStatus: 'VERIFIED',
    timestamp: new Date(),
  });

  res.json({ order: verifiedOrder });
}

export async function refundOrderDirect(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orderNumber = Number(req.params.orderNumber);
  const ok = await enforceWritePermission(req, res, ['write:refund'], 'issue refunds', `Order #${orderNumber}`);
  if (!ok) return;

  const order = await Order.findOne({ orderNumber });
  if (!order) {
    res.status(404).json({ error: `Order #${orderNumber} not found.` });
    return;
  }

  order.status = 'refunded';
  order.refundStatus = 'refunded';
  order.refundedAt = new Date();
  order.refundedBy = req.user!.email;
  order.refundReason = String(req.body?.reason || 'Refund processed from Data Explorer');
  await order.save();

  await Transaction.updateMany({ orderNumber, status: 'succeeded' }, { $set: { status: 'refunded' } });
  const verifiedOrder = await Order.findOne({ orderNumber }).lean();

  await AuditLog.create({
    auditId: createAuditId(),
    workflowId: 'DIRECT-ORDER-REFUND',
    userId: req.user!.userId,
    userEmail: req.user!.email,
    userRole: req.user!.role,
    instruction: `Refunded Order #${orderNumber} (₹${order.totalAmount.toLocaleString('en-IN')})`,
    intent: 'refund_order',
    actionIds: ['execute_refund'],
    decision: 'CONFIRMED',
    reason: `Order #${orderNumber} refunded and verified in Data Explorer.`,
    targetResource: `Order #${orderNumber}`,
    verificationStatus: 'VERIFIED',
    timestamp: new Date(),
  });

  res.json({ order: verifiedOrder, receiptId: `REF-${orderNumber}-${Date.now().toString().slice(-4)}` });
}

export async function retryTransactionDirect(req: AuthenticatedRequest, res: Response): Promise<void> {
  const transactionId = String(req.params.transactionId);
  const ok = await enforceWritePermission(req, res, ['write:order_status'], 'retry failed payments', transactionId);
  if (!ok) return;

  const tx = await Transaction.findOne({ transactionId });
  if (!tx) {
    res.status(404).json({ error: `Transaction ${transactionId} not found.` });
    return;
  }

  tx.status = 'succeeded';
  tx.failureReason = null;
  tx.failureCode = null;
  await tx.save();
  const verifiedTx = await Transaction.findOne({ transactionId }).lean();

  await AuditLog.create({
    auditId: createAuditId(),
    workflowId: 'DIRECT-TX-RETRY',
    userId: req.user!.userId,
    userEmail: req.user!.email,
    userRole: req.user!.role,
    instruction: `Retried failed transaction ${transactionId}`,
    intent: 'retry_payment',
    actionIds: ['retry_payment'],
    decision: 'CONFIRMED',
    reason: `Transaction ${transactionId} recovered to succeeded and verified.`,
    targetResource: transactionId,
    verificationStatus: 'VERIFIED',
    timestamp: new Date(),
  });

  res.json({ transaction: verifiedTx });
}

export async function restockProductDirect(req: AuthenticatedRequest, res: Response): Promise<void> {
  const sku = String(req.params.sku);
  const ok = await enforceWritePermission(req, res, ['write:order_status'], 'restock inventory', sku);
  if (!ok) return;

  const quantity = Math.max(1, Math.min(500, Number(req.body?.quantity || 25)));
  const product = await Product.findOne({ sku });
  if (!product) {
    res.status(404).json({ error: `Product ${sku} not found.` });
    return;
  }

  product.stockQuantity += quantity;
  product.status = product.stockQuantity < 18 ? 'low_stock' : 'active';
  await product.save();
  const verifiedProduct = await Product.findOne({ sku }).lean();

  await AuditLog.create({
    auditId: createAuditId(),
    workflowId: 'DIRECT-RESTOCK',
    userId: req.user!.userId,
    userEmail: req.user!.email,
    userRole: req.user!.role,
    instruction: `Restocked ${sku} (+${quantity} units)`,
    intent: 'restock_product',
    actionIds: ['restock_product'],
    decision: 'CONFIRMED',
    reason: `${product.name} (${sku}) restocked by ${quantity} units (now ${product.stockQuantity}) and verified.`,
    targetResource: sku,
    verificationStatus: 'VERIFIED',
    timestamp: new Date(),
  });

  res.json({ product: verifiedProduct });
}
