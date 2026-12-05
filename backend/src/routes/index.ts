import { Router } from 'express';
import { authenticateJWT } from '../middleware/auth.js';
import { requireRoles } from '../middleware/rbac.js';
import { intentRateLimiter } from '../middleware/rateLimiter.js';
import { login, demoSession, getMe } from '../controllers/authController.js';
import { runIntent, confirmWorkflow, cancelWorkflow } from '../controllers/intentController.js';
import { getWorkspaceOverview } from '../controllers/workspaceController.js';
import {
  listTransactions,
  listOrders,
  listProducts,
  listCustomers,
  createOrder,
  updateOrderStatusDirect,
  refundOrderDirect,
  retryTransactionDirect,
  restockProductDirect,
} from '../controllers/dataController.js';
import {
  listWorkflows,
  getWorkflowById,
  exportWorkflowCsv,
  exportWorkflowHistoryCsv,
} from '../controllers/workflowController.js';
import { listAuditLogs, exportAuditLogsCsv } from '../controllers/auditController.js';
import { getPermissionsOverview, updateUserRole } from '../controllers/permissionsController.js';
import { getHealth, resetDemoWorkspace } from '../controllers/healthController.js';

const router = Router();

// Public health & auth endpoints
router.get('/health', getHealth);
router.post('/auth/login', login);
router.post('/auth/demo-session', demoSession);

// Authenticated routes
router.use(authenticateJWT);

router.get('/auth/me', getMe);
router.get('/workspace/overview', getWorkspaceOverview);
router.post('/workspace/reset-demo', requireRoles('ADMIN'), resetDemoWorkspace);

// Intent Engine & Workflow Execution
router.post('/intent/run', intentRateLimiter, runIntent);
router.post('/intent/confirm', intentRateLimiter, confirmWorkflow);
router.post('/intent/cancel', cancelWorkflow);

// Data Explorer (backed by MongoDB, interactive CRUD & actions)
router.get('/data/transactions', listTransactions);
router.post('/data/transactions/:transactionId/retry', retryTransactionDirect);
router.get('/data/orders', listOrders);
router.post('/data/orders', createOrder);
router.patch('/data/orders/:orderNumber/status', updateOrderStatusDirect);
router.post('/data/orders/:orderNumber/refund', refundOrderDirect);
router.get('/data/products', listProducts);
router.patch('/data/products/:sku/restock', restockProductDirect);
router.get('/data/customers', listCustomers);

// Workflows & Reporting
router.get('/workflows', listWorkflows);
router.get('/workflows/export-csv', exportWorkflowHistoryCsv);
router.get('/workflows/:workflowId', getWorkflowById);
router.get('/workflows/:workflowId/export-csv', exportWorkflowCsv);

// Audit & Governance
router.get('/audit', listAuditLogs);
router.get('/audit/export-csv', exportAuditLogsCsv);
router.get('/permissions', getPermissionsOverview);
router.patch('/permissions/users/:userId/role', requireRoles('ADMIN'), updateUserRole);

export default router;
