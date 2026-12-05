import {
  handleFallbackRequest,
  hasLocalWorkflow,
  mergeAuditLogsWithLocal,
  mergeWorkflowsWithLocal,
} from './localFallbackStore';
import { AuditLogEntry, WorkflowExecution } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'nexus_jwt_token';

type BoolListener = (val: boolean) => void;
const offlineListeners = new Set<BoolListener>();
let currentOfflineMode = false;

export function isOfflineMode(): boolean {
  return currentOfflineMode;
}

export function onOfflineModeChange(listener: BoolListener): () => void {
  offlineListeners.add(listener);
  listener(currentOfflineMode);
  return () => offlineListeners.delete(listener);
}

function setOfflineMode(next: boolean) {
  if (currentOfflineMode !== next) {
    currentOfflineMode = next;
    offlineListeners.forEach((fn) => fn(next));
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function probeBackendHealth(): Promise<{
  online: boolean;
  seeded: boolean;
  databaseMode?: string;
  geminiConfigured?: boolean;
  model?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      setOfflineMode(true);
      return { online: false, seeded: true };
    }
    const data = await res.json();
    const ok = data?.status === 'ok' && Boolean(data?.database?.seeded);
    setOfflineMode(!ok);
    return {
      online: ok,
      seeded: Boolean(data?.database?.seeded),
      databaseMode: data?.database?.mode,
      geminiConfigured: Boolean(data?.ai?.geminiConfigured),
      model: data?.ai?.model,
    };
  } catch {
    clearTimeout(timer);
    setOfflineMode(true);
    return { online: false, seeded: true };
  }
}

async function runFallback<T>(path: string, options: RequestInit): Promise<T> {
  try {
    return await handleFallbackRequest<T>(path, options);
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err && typeof err === 'object' && 'status' in err && 'message' in err) {
      throw new ApiError(Number((err as { status: number }).status), String((err as { message: string }).message));
    }
    throw err;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token && !token.startsWith('local-demo-')) {
    headers.Authorization = `Bearer ${token}`;
  }

  // If we already have a local-demo token and are calling an authenticated endpoint, try network first only if not offline,
  // or if backend is back online allow login/demo-session to swap for real JWT.
  // If a pending workflow was created in the local fallback store (e.g. offline -> online transition),
  // confirm/cancel/inspect it against the same local store that created it.
  if (
    (path === '/intent/confirm' || path === '/intent/cancel') &&
    options.body
  ) {
    try {
      const parsed = JSON.parse(String(options.body));
      if (parsed?.workflowId && hasLocalWorkflow(parsed.workflowId)) {
        return runFallback<T>(path, options);
      }
    } catch {
      // continue normally
    }
  }

  if (currentOfflineMode && !path.startsWith('/health') && !path.startsWith('/auth/demo-session') && !path.startsWith('/auth/login')) {
    return runFallback<T>(path, options);
  }

  const timeoutMs = path.startsWith('/intent/') ? 6500 : 3000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.status >= 500 || response.status === 404 && response.headers.get('content-type')?.includes('text/html')) {
      setOfflineMode(true);
      return await runFallback<T>(path, options);
    }

    if (!response.ok) {
      let msg = `Request failed (${response.status})`;
      try {
        const errBody = await response.json();
        msg = errBody.message || errBody.error || msg;
      } catch {
        // fallback message
      }
      // If 401 with local-demo token or 404 on an offline-created workflow, fallback cleanly
      if (
        (response.status === 401 && token?.startsWith('local-demo-')) ||
        (response.status === 404 && (path.startsWith('/workflows/') || path.startsWith('/intent/')))
      ) {
        return await runFallback<T>(path, options);
      }
      throw new ApiError(response.status, msg);
    }

    const data = (await response.json()) as T;
    setOfflineMode(false);

    if (path.startsWith('/workflows?') && (data as { items?: WorkflowExecution[] })?.items) {
      return { items: mergeWorkflowsWithLocal((data as { items: WorkflowExecution[] }).items) } as T;
    }
    if (path.startsWith('/audit?') && (data as { items?: AuditLogEntry[] })?.items) {
      return { items: mergeAuditLogsWithLocal((data as { items: AuditLogEntry[] }).items) } as T;
    }

    return data;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof ApiError) {
      throw err;
    }
    // Network unreachable, timeout, or Vite proxy connection refused -> run local fallback seamlessly
    setOfflineMode(true);
    return await runFallback<T>(path, options);
  }
}
