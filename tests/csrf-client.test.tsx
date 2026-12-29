// @vitest-environment jsdom
import React from 'react';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../apps/web/src/context/AuthContext';
import { api, setCsrfToken } from '../apps/web/src/services/api';

type FetchCall = { url: string; init?: RequestInit };

const USER = {
  id: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  walletAddress: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  name: 'GAAAAA…AWHF',
  authMode: 'wallet' as const,
};

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Frontend CSRF token handling', () => {
  let calls: FetchCall[];

  beforeEach(() => {
    calls = [];
    setCsrfToken(null);
    document.cookie = 'escrowai_csrf=decoy-cookie-value; path=/';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken(null);
  });

  it('restores the CSRF token from /auth/me and sends it from memory, not document.cookie', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/auth/me')) {
          return jsonResponse(200, { ok: true, user: USER, csrfToken: 'restored-token' });
        }
        if (url.endsWith('/auth/logout')) {
          return jsonResponse(200, { ok: true });
        }
        return jsonResponse(404, { ok: false, error: 'Not found' });
      })
    );

    let ctx: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      ctx = useAuth();
      return null;
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(ctx?.user?.id).toBe(USER.id));

    await act(async () => {
      await api.logout();
    });

    const logoutCall = calls.find((c) => c.url.endsWith('/auth/logout'));
    expect(logoutCall?.init?.headers).toMatchObject({ 'X-CSRF-Token': 'restored-token' });
  });

  it('keeps the verified token when a slow /auth/me restore resolves after login', async () => {
    const me = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/auth/me')) return me.promise;
        if (url.endsWith('/auth/verify')) {
          return jsonResponse(200, { ok: true, user: USER, csrfToken: 'verified-token' });
        }
        if (url.endsWith('/auth/logout')) {
          return jsonResponse(200, { ok: true });
        }
        return jsonResponse(404, { ok: false, error: 'Not found' });
      })
    );

    let ctx: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      ctx = useAuth();
      return null;
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(ctx).not.toBeNull());

    await act(async () => {
      await ctx!.verifyWalletChallenge('signed-transaction-xdr');
    });
    expect(ctx!.user?.id).toBe(USER.id);

    // The earlier /auth/me request now completes with a signed-out response.
    await act(async () => {
      me.resolve(jsonResponse(401, { ok: false, error: 'Authentication required' }));
      await me.promise;
    });

    // The verified session and its CSRF token must not be cleared.
    expect(ctx!.user?.id).toBe(USER.id);
    await act(async () => {
      await api.logout();
    });
    const logoutCall = calls.find((c) => c.url.endsWith('/auth/logout'));
    expect(logoutCall?.init?.headers).toMatchObject({ 'X-CSRF-Token': 'verified-token' });
  });

  it('clears the in-memory CSRF token on logout so later writes have no header', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/auth/me')) {
          return jsonResponse(200, { ok: true, user: USER, csrfToken: 'restored-token' });
        }
        return jsonResponse(200, { ok: true });
      })
    );

    let ctx: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      ctx = useAuth();
      return null;
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(ctx?.user?.id).toBe(USER.id));

    await act(async () => {
      await ctx!.logout();
    });
    expect(ctx!.user).toBeNull();

    await act(async () => {
      await api.logout();
    });
    const logoutCalls = calls.filter((c) => c.url.endsWith('/auth/logout'));
    expect(logoutCalls).toHaveLength(2);
    const headers = logoutCalls[1].init?.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBeUndefined();
  });
});
