import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, onAuthExpired, setCsrfToken } from '../services/api';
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
  // Incremented on login/logout so a slow /auth/me restore cannot overwrite a
  // newer authentication state.
  const authRevisionRef = useRef(0);

  // Server is the source of truth for authentication. On mount, validate the
  // session cookie with /auth/me rather than trusting any client-side storage.
  // The CSRF token is restored from the same response and kept in memory.
  useEffect(() => {
    let mounted = true;
    const startRevision = authRevisionRef.current;
    api
      .getMe()
      .then((res) => {
        if (!mounted || authRevisionRef.current !== startRevision) return;
        setCsrfToken(res.csrfToken);
        setUser(res.user);
      })
      .catch(() => {
        if (!mounted || authRevisionRef.current !== startRevision) return;
        setCsrfToken(null);
        setUser(null);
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
      setCsrfToken(null);
      setUser(null);
      navigate('/auth', { replace: true });
    });
  }, [navigate]);

  const verifyWalletChallenge = useCallback(async (signedTransactionXdr: string) => {
    const res = await api.verifyChallenge(signedTransactionXdr);
    authRevisionRef.current += 1;
    setCsrfToken(res.csrfToken);
    setUser(res.user);
    setLoading(false);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    authRevisionRef.current += 1;
    try {
      await api.logout();
    } catch {
      // Ignore logout errors — clear local state regardless.
    }
    setCsrfToken(null);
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
