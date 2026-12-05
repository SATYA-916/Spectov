import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { AuthUser, UserRole } from '../types';
import { apiRequest, getStoredToken, onOfflineModeChange, setStoredToken } from '../lib/api';
import { getActiveFallbackUser, setActiveFallbackRole } from '../lib/localFallbackStore';

const ROLE_STORAGE_KEY = 'nexus_demo_role';

function readPersistedRole(): UserRole {
  try {
    const raw = localStorage.getItem(ROLE_STORAGE_KEY);
    if (raw === 'ANALYST' || raw === 'MANAGER' || raw === 'ADMIN') return raw;
  } catch {
    // ignore
  }
  return 'ANALYST';
}

function writePersistedRole(role: UserRole) {
  try {
    localStorage.setItem(ROLE_STORAGE_KEY, role);
  } catch {
    // ignore
  }
  setActiveFallbackRole(role);
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  switchDemoRole: (role: UserRole) => Promise<void>;
  loginWithCredentials: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const persistedInitialRole = readPersistedRole();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const userRoleRef = useRef<UserRole>(persistedInitialRole);

  useEffect(() => {
    if (user?.role) {
      userRoleRef.current = user.role;
      writePersistedRole(user.role);
    }
  }, [user?.role]);

  const initSession = useCallback(async () => {
    setLoading(true);
    const savedRole = readPersistedRole();
    userRoleRef.current = savedRole;
    setActiveFallbackRole(savedRole);

    try {
      const token = getStoredToken();
      if (token && !token.startsWith('local-demo-')) {
        try {
          const me = await apiRequest<{ user: AuthUser }>('/auth/me');
          if (me.user.role === savedRole) {
            setUser(me.user);
            return;
          }
        } catch {
          setStoredToken(null);
        }
      }

      const demo = await apiRequest<{ token: string; user: AuthUser }>('/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role: savedRole }),
      });
      setStoredToken(demo.token);
      setUser(demo.user);
    } catch {
      const fallbackUser = getActiveFallbackUser();
      setUser(fallbackUser);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initSession();
  }, [initSession]);

  // When backend transitions from offline -> online, swap local-demo token for a real JWT silently
  useEffect(() => {
    let wasOffline = false;
    const unsub = onOfflineModeChange(async (offline) => {
      if (wasOffline && !offline) {
        const token = getStoredToken();
        if (!token || token.startsWith('local-demo-')) {
          try {
            const roleToRestore = readPersistedRole();
            const demo = await apiRequest<{ token: string; user: AuthUser }>('/auth/demo-session', {
              method: 'POST',
              body: JSON.stringify({ role: roleToRestore }),
            });
            setStoredToken(demo.token);
            setUser(demo.user);
          } catch {
            // Keep current user if swap fails
          }
        }
      }
      wasOffline = offline;
    });
    return () => unsub();
  }, []);

  const switchDemoRole = useCallback(async (role: UserRole) => {
    userRoleRef.current = role;
    writePersistedRole(role);
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setStoredToken(res.token);
    setUser(res.user);
  }, []);

  const loginWithCredentials = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    userRoleRef.current = res.user.role;
    writePersistedRole(res.user.role);
    setStoredToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, switchDemoRole, loginWithCredentials, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
