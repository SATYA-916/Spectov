import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '../lib/api';
import { useWorkspace } from '../context/WorkspaceContext';

export interface CreateOrderPayload {
  customerId: string;
  sku: string;
  quantity: number;
  paymentMethod: string;
}

/**
 * Shared operational mutation hook for direct Data Explorer and result-view actions.
 * Enforces backend/offline RBAC, invalidates dependent caches, and reports readable feedback.
 */
export function useWorkspaceMutations() {
  const queryClient = useQueryClient();
  const { showToast } = useWorkspace();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['data-explorer'] }),
      queryClient.invalidateQueries({ queryKey: ['workspace-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      queryClient.invalidateQueries({ queryKey: ['workflows'] }),
    ]);
  }, [queryClient]);

  const runMutation = useCallback(
    async <T>(key: string, fn: () => Promise<T>, successMessage: (res: T) => string): Promise<T | null> => {
      setBusyKey(key);
      setActionError(null);
      try {
        const result = await fn();
        await invalidateAll();
        showToast(successMessage(result));
        return result;
      } catch (err) {
        const msg =
          err instanceof ApiError || (err && typeof err === 'object' && 'message' in err)
            ? String((err as { message: string }).message)
            : 'Operation failed.';
        setActionError(msg);
        showToast(msg);
        return null;
      } finally {
        setBusyKey(null);
      }
    },
    [invalidateAll, showToast]
  );

  const createOrder = useCallback(
    (payload: CreateOrderPayload) =>
      runMutation<{ order: Record<string, unknown>; transaction: Record<string, unknown> }>(
        'create-order',
        () =>
          apiRequest('/data/orders', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        (res) => `Created Order #${String(res.order.orderNumber)} and verified payment ${String(res.transaction.transactionId)}.`
      ),
    [runMutation]
  );

  const updateOrderStatus = useCallback(
    (orderNumber: number, status: 'processing' | 'shipped' | 'delivered' | 'delayed' | 'cancelled') =>
      runMutation<{ order: Record<string, unknown> }>(
        `order-status-${orderNumber}`,
        () =>
          apiRequest(`/data/orders/${orderNumber}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
          }),
        () => `Updated Order #${orderNumber} to ${status}.`
      ),
    [runMutation]
  );

  const refundOrder = useCallback(
    (orderNumber: number, reason = 'Refund issued from workspace explorer') =>
      runMutation<{ order: Record<string, unknown>; receiptId?: string }>(
        `order-refund-${orderNumber}`,
        () =>
          apiRequest(`/data/orders/${orderNumber}/refund`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
          }),
        (res) =>
          `Refund verified for Order #${orderNumber}${res.receiptId ? ` (${res.receiptId})` : ''}.`
      ),
    [runMutation]
  );

  const retryTransaction = useCallback(
    (transactionId: string) =>
      runMutation<{ transaction: Record<string, unknown> }>(
        `retry-${transactionId}`,
        () =>
          apiRequest(`/data/transactions/${encodeURIComponent(transactionId)}/retry`, {
            method: 'POST',
          }),
        () => `Payment retry succeeded for ${transactionId}.`
      ),
    [runMutation]
  );

  const restockProduct = useCallback(
    (sku: string, quantity = 25) =>
      runMutation<{ product: Record<string, unknown> }>(
        `restock-${sku}`,
        () =>
          apiRequest(`/data/products/${encodeURIComponent(sku)}/restock`, {
            method: 'PATCH',
            body: JSON.stringify({ quantity }),
          }),
        (res) => `Restocked ${sku} (+${quantity} units -> ${String(res.product.stockQuantity)} in stock).`
      ),
    [runMutation]
  );

  return {
    busyKey,
    actionError,
    clearActionError: () => setActionError(null),
    createOrder,
    updateOrderStatus,
    refundOrder,
    retryTransaction,
    restockProduct,
  };
}
