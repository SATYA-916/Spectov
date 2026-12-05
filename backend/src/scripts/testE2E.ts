import assert from 'node:assert/strict';
import http from 'node:http';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ensureSeeded } from '../services/seedService.js';
import { createApp } from '../app.js';

async function requestJson(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = path.includes('export-csv') ? text : JSON.parse(text);
  return { status: res.status, data };
}

async function runTests() {
  await connectDatabase();
  const seeded = await ensureSeeded(true);
  console.log('[E2E] Seeded database:', seeded.counts);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind test server');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  try {
    // 1. Health check
    const health = await requestJson(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    console.log('[E2E] Health OK:', health.data.database);

    // 2. Demo login as ANALYST + real password login test
    const loginRes = await requestJson(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'analyst@nexus-demo.io', password: 'NexusDemo!2026' },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.role, 'ANALYST');
    const analystToken = loginRes.data.token as string;
    console.log('[E2E] Real password login OK for ANALYST');

    // 3. Demo A: Payment Investigation
    const demoA = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: analystToken,
      body: {
        instruction: "Investigate today's failed payments and generate a report showing the main failure reasons.",
      },
    });
    assert.equal(demoA.status, 200);
    assert.equal(demoA.data.workflow.status, 'completed');
    assert.equal(demoA.data.workflow.dynamicView, 'payment_investigation');
    assert.ok(demoA.data.workflow.results.transactions.length > 0, 'Expected today failed transactions');
    assert.ok(demoA.data.workflow.results.groupedTransactions.length > 0, 'Expected failure groups');
    assert.ok(demoA.data.workflow.results.report, 'Expected generated report');
    const demoAStepNames = demoA.data.workflow.plan.steps.map((s: { name: string }) => s.name);
    assert.equal(new Set(demoAStepNames).size, demoAStepNames.length, 'Plan steps must be unique');
    assert.ok(!demoAStepNames.includes('Filter Transactions'), 'Should not duplicate fetch+filter steps');
    console.log(
      '[E2E] Demo A OK:',
      demoA.data.workflow.results.transactions.length,
      'failed txs,',
      demoA.data.workflow.results.groupedTransactions.length,
      'groups, steps:',
      demoAStepNames
    );

    // 4. CSV Export for Demo A
    const csvRes = await requestJson(baseUrl, `/workflows/${demoA.data.workflow.workflowId}/export-csv`, {
      token: analystToken,
    });
    assert.equal(csvRes.status, 200);
    assert.ok(String(csvRes.data).includes('Transaction ID'), 'CSV should include headers');
    console.log('[E2E] CSV Export OK');

    // 5. Demo B: Product Comparison
    const demoB = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: analystToken,
      body: { instruction: 'Compare the three highest-revenue products.' },
    });
    assert.equal(demoB.status, 200);
    assert.equal(demoB.data.workflow.status, 'completed');
    assert.equal(demoB.data.workflow.dynamicView, 'product_comparison');
    assert.equal(demoB.data.workflow.results.products.length, 3);
    console.log('[E2E] Demo B OK: top product =', demoB.data.workflow.results.products[0].name);

    // 6. Multi-turn Context Test
    const turn1 = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: analystToken,
      body: { instruction: 'Show failed payments.' },
    });
    assert.equal(turn1.data.workflow.status, 'needs_clarification');

    const turn2 = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: analystToken,
      body: {
        instruction: 'Only today.',
        conversationHistory: turn1.data.workflow.conversationContext,
        previousPlan: turn1.data.interpretedPlan,
      },
    });
    assert.equal(turn2.data.workflow.status, 'completed');
    assert.equal(turn2.data.workflow.dynamicView, 'payment_investigation');
    console.log('[E2E] Conversational context & clarification OK');

    // 7. Demo C (Part 1): Unauthorized Refund as ANALYST
    const demoCRejected = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: analystToken,
      body: { instruction: 'Refund order #1024.' },
    });
    assert.equal(demoCRejected.status, 200);
    assert.equal(demoCRejected.data.workflow.status, 'rejected');
    assert.ok(
      String(demoCRejected.data.workflow.assistantMessage).toLowerCase().includes("don't have permission"),
      'Expected friendly rejection message'
    );
    console.log('[E2E] Demo C (ANALYST rejection) OK');

    // 8. Demo C (Part 2): Switch to MANAGER -> Stage -> Confirm -> Verify
    const managerSession = await requestJson(baseUrl, '/auth/demo-session', {
      method: 'POST',
      body: { role: 'MANAGER' },
    });
    const managerToken = managerSession.data.token as string;

    const demoCStaged = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: managerToken,
      body: { instruction: 'Refund order #1024.' },
    });
    assert.equal(demoCStaged.data.workflow.status, 'awaiting_confirmation');

    const demoCConfirmed = await requestJson(baseUrl, '/intent/confirm', {
      method: 'POST',
      token: managerToken,
      body: { workflowId: demoCStaged.data.workflow.workflowId, refundReason: 'E2E Demo C verification' },
    });
    assert.equal(demoCConfirmed.data.workflow.status, 'completed');
    assert.equal(demoCConfirmed.data.workflow.results.refundReceipt.orderNumber, 1024);
    assert.equal(demoCConfirmed.data.workflow.results.refundReceipt.refundStatus, 'refunded');
    assert.ok(String(demoCConfirmed.data.workflow.results.refundReceipt.receiptId).startsWith('REF-'));
    console.log('[E2E] Demo C (MANAGER confirmation & verified refund) OK');

    // 9. Wider Intent Phrasing Tolerance & Unsupported Goal Check
    const phraseChecks = [
      { prompt: 'why did payments fail today', expectedView: 'payment_investigation', expectedStatus: 'completed' },
      { prompt: 'show me late shipments', expectedView: 'delayed_orders', expectedStatus: 'completed' },
      { prompt: 'which products earn the most', expectedView: 'product_comparison', expectedStatus: 'completed' },
      { prompt: 'give a refund for order 1024', expectedView: 'refund_execution', expectedStatus: 'awaiting_confirmation' },
      { prompt: 'mark order 1005 as shipped', expectedView: 'generic_results', expectedStatus: 'awaiting_confirmation' },
      { prompt: 'book a flight ticket to goa', expectedView: 'none', expectedStatus: 'failed' },
    ];
    for (const check of phraseChecks) {
      const res = await requestJson(baseUrl, '/intent/run', {
        method: 'POST',
        token: managerToken,
        body: { instruction: check.prompt },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.workflow.dynamicView, check.expectedView, `Prompt "${check.prompt}" view mismatch`);
      assert.equal(res.data.workflow.status, check.expectedStatus, `Prompt "${check.prompt}" status mismatch`);
    }
    console.log('[E2E] Wider phrasing & unsupported guardrails OK');

    // 10. Audit Trail & CSV Export checks (including CLARIFICATION & FAILED outcomes)
    const auditRes = await requestJson(baseUrl, '/audit', { token: managerToken });
    assert.equal(auditRes.status, 200);
    const decisions = auditRes.data.items.map((a: { decision: string }) => a.decision);
    assert.ok(decisions.includes('REJECTED'), 'Audit trail should record REJECTED attempt');
    assert.ok(decisions.includes('CONFIRMED'), 'Audit trail should record CONFIRMED refund');
    assert.ok(decisions.includes('CLARIFICATION'), 'Audit trail should record CLARIFICATION outcomes');
    assert.ok(decisions.includes('FAILED'), 'Audit trail should record FAILED/unsupported outcomes');

    const auditCsvRes = await requestJson(baseUrl, '/audit/export-csv', { token: managerToken });
    assert.equal(auditCsvRes.status, 200);
    assert.ok(String(auditCsvRes.data).includes('Outcome Reason'), 'Audit CSV should include headers');

    const historyCsvRes = await requestJson(baseUrl, '/workflows/export-csv', { token: managerToken });
    assert.equal(historyCsvRes.status, 200);
    assert.ok(String(historyCsvRes.data).includes('Workflow ID'), 'History CSV should include headers');
    console.log('[E2E] Audit Trail & CSV exports OK:', auditRes.data.items.length, 'entries');

    // 11. Interactive CRUD & Expanded Intent Workflows
    const lowStockRes = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: managerToken,
      body: { instruction: 'Show low stock products' },
    });
    assert.equal(lowStockRes.status, 200);
    assert.equal(lowStockRes.data.workflow.status, 'completed');
    assert.equal(lowStockRes.data.workflow.intentType, 'query_products');

    const pmCompareRes = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: managerToken,
      body: { instruction: 'Compare payment methods' },
    });
    assert.equal(pmCompareRes.status, 200);
    assert.equal(pmCompareRes.data.workflow.status, 'completed');
    assert.ok(pmCompareRes.data.workflow.results.groupedTransactions.length >= 2);

    const custs = await requestJson(baseUrl, '/data/customers?limit=1', { token: managerToken });
    const prods = await requestJson(baseUrl, '/data/products?limit=1', { token: managerToken });
    const failedTxs = await requestJson(baseUrl, '/data/transactions?status=failed&limit=1', { token: managerToken });
    const custId = custs.data.items[0].customerId as string;
    const sku = prods.data.items[0].sku as string;
    const failedTxnId = failedTxs.data.items[0].transactionId as string;

    // ANALYST must get 403 on direct order creation
    const blockedCreate = await requestJson(baseUrl, '/data/orders', {
      method: 'POST',
      token: analystToken,
      body: { customerId: custId, sku, quantity: 1, paymentMethod: 'UPI' },
    });
    assert.equal(blockedCreate.status, 403);

    // MANAGER creates order -> status update -> restock -> TXN retry workflow
    const createdOrder = await requestJson(baseUrl, '/data/orders', {
      method: 'POST',
      token: managerToken,
      body: { customerId: custId, sku, quantity: 2, paymentMethod: 'UPI' },
    });
    assert.equal(createdOrder.status, 201);
    const createdOrderNum = createdOrder.data.order.orderNumber as number;

    const deliveredRes = await requestJson(baseUrl, `/data/orders/${createdOrderNum}/status`, {
      method: 'PATCH',
      token: managerToken,
      body: { status: 'delivered' },
    });
    assert.equal(deliveredRes.status, 200);
    assert.equal(deliveredRes.data.order.status, 'delivered');

    const restockRes = await requestJson(baseUrl, `/data/products/${sku}/restock`, {
      method: 'PATCH',
      token: managerToken,
      body: { quantity: 25 },
    });
    assert.equal(restockRes.status, 200);

    const retryStaged = await requestJson(baseUrl, '/intent/run', {
      method: 'POST',
      token: managerToken,
      body: { instruction: `Retry transaction ${failedTxnId}` },
    });
    assert.equal(retryStaged.data.workflow.status, 'awaiting_confirmation');
    const retryConfirmed = await requestJson(baseUrl, '/intent/confirm', {
      method: 'POST',
      token: managerToken,
      body: { workflowId: retryStaged.data.workflow.workflowId },
    });
    assert.equal(retryConfirmed.data.workflow.status, 'completed');
    console.log('[E2E] Interactive CRUD, Restock, TXN Retry & New Queries OK');

    console.log('\nALL E2E BACKEND CHECKS PASSED.');
  } finally {
    server.close();
    await disconnectDatabase();
  }
}

runTests().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exit(1);
});
