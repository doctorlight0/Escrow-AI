import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  loginDemo: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Server is the source of truth for authentication. On mount, validate the
  // session cookie with /auth/me rather than trusting any client-side storage.
  useEffect(() => {
    let mounted = true;
    api.getMe()
      .then((res) => {
        if (mounted) setUser(res.user);
      })
      .catch(() => {
        // Session invalid, expired, or missing — treat as unauthenticated.
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  const loginDemo = async () => {
    const res = await api.demoLogin();
    setUser(res.user);
  };

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
  };

  const register = async (email: string, name: string, password: string) => {
    const res = await api.register(email, name, password);
    setUser(res.user);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout errors — clear local state regardless.
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginDemo, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
