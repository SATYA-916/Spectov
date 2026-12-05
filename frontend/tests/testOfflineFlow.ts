import assert from 'node:assert/strict';

// Simulate browser localStorage in Node to verify deterministic seeding, offline Approve & Execute,
// History & Audit completeness, and persistence across full page reloads.
const storageMap = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return storageMap.size;
  },
  clear() {
    storageMap.clear();
  },
  getItem(key: string) {
    return storageMap.get(key) ?? null;
  },
  key(index: number) {
    return Array.from(storageMap.keys())[index] ?? null;
  },
  removeItem(key: string) {
    storageMap.delete(key);
  },
  setItem(key: string, value: string) {
    if (value.length > 4_500_000) {
      throw new Error('QuotaExceededError: localStorage limit exceeded');
    }
    storageMap.set(key, String(value));
  },
};

async function runOfflineRegression() {
  const store = await import('../src/lib/localFallbackStore.ts');

  // 1. Deterministic dataset check across fresh loads
  const ov1 = store.handleFallbackRequest<{
    statistics: {
      todayFailedCount: number;
      todayFailedAmount: number;
      todayTotalTransactions: number;
      totalOrders: number;
      totalProducts: number;
      totalCustomers: number;
    };
  }>('/workspace/overview');

  assert.equal(ov1.statistics.todayTotalTransactions, 42);
  assert.equal(ov1.statistics.todayFailedCount, 18);
  assert.equal(ov1.statistics.totalOrders, 200);
  assert.equal(ov1.statistics.totalProducts, 100);
  assert.equal(ov1.statistics.totalCustomers, 100);
  const fixedFailedTotal = ov1.statistics.todayFailedAmount;
  assert.ok(fixedFailedTotal > 0, 'Fixed failed total must be > 0');

  // Simulate full reload and verify exact same numbers
  store.__resetMemoryForTestOnly();
  const ov2 = store.handleFallbackRequest<typeof ov1>('/workspace/overview');
  assert.equal(ov2.statistics.todayFailedAmount, fixedFailedTotal, 'Failed total must stay identical across loads');
  assert.equal(ov2.statistics.todayFailedCount, 18);
  assert.equal(ov2.statistics.todayTotalTransactions, 42);
  console.log('[OFFLINE-TEST] 1. Deterministic dataset OK: 18/42 failed, fixed total =', fixedFailedTotal);

  // 2. Preset failed payments intent
  const fp = store.handleFallbackRequest<{
    workflow: {
      workflowId: string;
      status: string;
      plan: { steps: Array<{ name: string; actionId: string }> };
      results: { statistics: { failedCount: number; totalTransactionsInWindow: number; failedAmount: number } };
    };
  }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({
      instruction: "Investigate today's failed payments and generate a report showing the main failure reasons.",
    }),
  });
  assert.equal(fp.workflow.status, 'completed');
  assert.equal(fp.workflow.results.statistics.failedCount, 18);
  assert.equal(fp.workflow.results.statistics.totalTransactionsInWindow, 42);
  assert.equal(fp.workflow.results.statistics.failedAmount, fixedFailedTotal);
  console.log('[OFFLINE-TEST] 2. Failed payments preset OK (18 of 42, exact total)');

  // 3. Refund as ANALYST -> blocked with permission reason
  store.handleFallbackRequest('/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'ANALYST' }),
  });
  const rej = store.handleFallbackRequest<{
    workflow: { status: string; assistantMessage: string; plan: { steps: Array<{ actionId: string }> } };
  }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Refund order #1024.' }),
  });
  assert.equal(rej.workflow.status, 'rejected');
  assert.ok(rej.workflow.assistantMessage.includes("don't have permission"));
  assert.ok(rej.workflow.plan.steps.some((s) => s.actionId === 'execute_refund'));
  assert.ok(!rej.workflow.plan.steps.some((s) => s.actionId === 'simulate_refund'));
  console.log('[OFFLINE-TEST] 3. ANALYST refund rejection + execute_refund label OK');

  // 4. Switch to MANAGER -> Stage -> Reload simulation -> Approve & Execute -> Reload -> Verify Data Explorer
  store.handleFallbackRequest('/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'MANAGER' }),
  });
  const staged = store.handleFallbackRequest<{ workflow: { workflowId: string; status: string } }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Refund order #1024.' }),
  });
  assert.equal(staged.workflow.status, 'awaiting_confirmation');

  // Simulate memory cleared before Approve & Execute to prove localStorage persistence
  store.__resetMemoryForTestOnly();
  const confirmed = store.handleFallbackRequest<{
    workflow: {
      status: string;
      results: { refundReceipt: { receiptId: string; refundStatus: string; orderNumber: number } };
    };
  }>('/intent/confirm', {
    method: 'POST',
    body: JSON.stringify({ workflowId: staged.workflow.workflowId }),
  });
  assert.equal(confirmed.workflow.status, 'completed');
  assert.ok(confirmed.workflow.results.refundReceipt.receiptId.startsWith('REF-1024-'));
  assert.equal(confirmed.workflow.results.refundReceipt.refundStatus, 'refunded');
  console.log('[OFFLINE-TEST] 4. Offline Approve & Execute OK:', confirmed.workflow.results.refundReceipt.receiptId);

  // 5. Vague intent asks for clarification
  const vague = store.handleFallbackRequest<{ workflow: { status: string; assistantMessage: string } }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Show failed payments.' }),
  });
  assert.equal(vague.workflow.status, 'needs_clarification');
  console.log('[OFFLINE-TEST] 5. Vague intent clarification OK');

  // 6. Simulate full page reload and verify Order #1024, Workflow History, and Audit Trail
  store.__resetMemoryForTestOnly();
  const ord1024 = store.handleFallbackRequest<{ items: Array<{ orderNumber: number; status: string; refundStatus: string }> }>(
    '/data/orders?search=1024'
  );
  assert.equal(ord1024.items[0].orderNumber, 1024);
  assert.equal(ord1024.items[0].status, 'refunded');
  assert.equal(ord1024.items[0].refundStatus, 'refunded');

  const hist = store.handleFallbackRequest<{ items: Array<{ instruction: string; status: string }> }>('/workflows');
  const aud = store.handleFallbackRequest<{ items: Array<{ instruction: string; decision: string; actionIds: string[] }> }>('/audit');
  assert.ok(hist.items.length >= 5, `Expected all runs in History, got ${hist.items.length}`);
  assert.ok(aud.items.length >= 5, `Expected all runs in Audit, got ${aud.items.length}`);
  assert.ok(aud.items.some((a) => a.decision === 'CLARIFICATION' && a.instruction === 'Show failed payments.'));
  assert.ok(aud.items.some((a) => a.decision === 'REJECTED'));
  assert.ok(aud.items.some((a) => a.decision === 'CONFIRMED'));
  assert.ok(aud.items.every((a) => !a.actionIds.includes('simulate_refund')));
  console.log('[OFFLINE-TEST] 6. Post-reload Data Explorer, History, and Audit Trail OK:', {
    historyCount: hist.items.length,
    auditCount: aud.items.length,
    deltaBytes: storageMap.get('nexus_local_delta_v2')?.length,
  });

  // 7. Interactive intents & direct CRUD operations (offline persistence + RBAC)
  const lowStockIntent = store.handleFallbackRequest<{
    workflow: { status: string; intentType: string; results: { products: Array<{ sku: string; stockQuantity: number }> } };
  }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Show low stock products' }),
  });
  assert.equal(lowStockIntent.workflow.status, 'completed');
  assert.equal(lowStockIntent.workflow.intentType, 'query_products');
  assert.ok(lowStockIntent.workflow.results.products.length > 0, 'Expected low-stock products');

  const pmCompare = store.handleFallbackRequest<{
    workflow: { status: string; results: { groupedTransactions: Array<{ key: string; count: number }> } };
  }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: 'Compare payment methods' }),
  });
  assert.equal(pmCompare.workflow.status, 'completed');
  assert.ok(pmCompare.workflow.results.groupedTransactions.length >= 2, 'Expected grouped payment methods');

  // Verify ANALYST is blocked from direct POST /data/orders with 403
  store.handleFallbackRequest('/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'ANALYST' }),
  });
  const custList = store.handleFallbackRequest<{ items: Array<{ customerId: string }> }>('/data/customers?limit=5');
  const prodList = store.handleFallbackRequest<{ items: Array<{ sku: string; stockQuantity: number }> }>('/data/products?limit=5');
  const initialStock = prodList.items[0].stockQuantity;
  const targetSku = prodList.items[0].sku;
  let analystBlocked = false;
  try {
    store.handleFallbackRequest('/data/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: custList.items[0].customerId,
        sku: prodList.items[0].sku,
        quantity: 2,
        paymentMethod: 'UPI',
      }),
    });
  } catch (err) {
    if (err && typeof err === 'object' && (err as { status?: number }).status === 403) {
      analystBlocked = true;
    }
  }
  assert.ok(analystBlocked, 'ANALYST must be blocked with 403 on direct order creation');

  // Switch to MANAGER -> Create Order -> Reload -> Verify persisted -> Restock -> Retry TXN
  store.handleFallbackRequest('/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ role: 'MANAGER' }),
  });
  const createdOrderRes = store.handleFallbackRequest<{ order: { orderNumber: number } }>('/data/orders', {
    method: 'POST',
    body: JSON.stringify({
      customerId: custList.items[0].customerId,
      sku: prodList.items[0].sku,
      quantity: 2,
      paymentMethod: 'UPI',
    }),
  });
  const createdNum = createdOrderRes.order.orderNumber;

  const restockRes = store.handleFallbackRequest<{ product: { stockQuantity: number } }>(
    `/data/products/${targetSku}/restock`,
    { method: 'PATCH', body: JSON.stringify({ quantity: 25 }) }
  );
  assert.equal(restockRes.product.stockQuantity, initialStock - 2 + 25);

  const failedTxs = store.handleFallbackRequest<{ items: Array<{ transactionId: string }> }>('/data/transactions?status=failed&limit=5');
  const targetTxnId = failedTxs.items[0].transactionId;
  const retryStage = store.handleFallbackRequest<{ workflow: { workflowId: string; status: string } }>('/intent/run', {
    method: 'POST',
    body: JSON.stringify({ instruction: `Retry transaction ${targetTxnId}` }),
  });
  assert.equal(retryStage.workflow.status, 'awaiting_confirmation');
  const retryDone = store.handleFallbackRequest<{ workflow: { status: string } }>('/intent/confirm', {
    method: 'POST',
    body: JSON.stringify({ workflowId: retryStage.workflow.workflowId }),
  });
  assert.equal(retryDone.workflow.status, 'completed');

  // Reload from localStorage and verify created order, restocked SKU, and retried TXN persisted
  store.__resetMemoryForTestOnly();
  const createdLookup = store.handleFallbackRequest<{ items: Array<{ orderNumber: number }> }>(`/data/orders?search=${createdNum}`);
  assert.equal(createdLookup.items[0]?.orderNumber, createdNum);
  const retriedLookup = store.handleFallbackRequest<{ items: Array<{ transactionId: string; status: string }> }>(
    `/data/transactions?search=${targetTxnId}`
  );
  assert.equal(retriedLookup.items[0]?.status, 'succeeded');
  console.log('[OFFLINE-TEST] 7. Interactive CRUD, RBAC 403, TXN retry, Restock, and persistence OK');

  // 8. Reset Demo Dataset restores exact same fixed total
  store.handleFallbackRequest('/workspace/reset-demo', { method: 'POST' });
  const ovReset = store.handleFallbackRequest<typeof ov1>('/workspace/overview');
  assert.equal(ovReset.statistics.todayFailedAmount, fixedFailedTotal);
  console.log('[OFFLINE-TEST] 8. Reset Demo Dataset deterministic check OK');
  console.log('\nALL OFFLINE REGRESSION CHECKS PASSED.');
}

runOfflineRegression().catch((err) => {
  console.error('[OFFLINE-TEST FAILED]', err);
  process.exit(1);
});
