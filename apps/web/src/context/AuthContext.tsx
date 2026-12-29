import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, onAuthExpired } from '../services/api';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  /** Exchanges a SEP-10 signed challenge for an HttpOnly server session. */
  verifyWalletChallenge: (signedTransactionXdr: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // Server is the source of truth for authentication. On mount, validate the
  // session cookie with /auth/me rather than trusting any client-side storage.
  useEffect(() => {
    let mounted = true;
    api
      .getMe()
      .then((res) => {
        if (mounted) setUser(res.user);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Redirect to sign-in and clear local state if any API call returns 401
  // (session expired or revoked).
  useEffect(() => {
    onAuthExpired(() => {
      setUser(null);
      navigate('/auth', { replace: true });
    });
  }, [navigate]);

  const verifyWalletChallenge = useCallback(async (signedTransactionXdr: string) => {
    const res = await api.verifyChallenge(signedTransactionXdr);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout errors — clear local state regardless.
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, verifyWalletChallenge, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
