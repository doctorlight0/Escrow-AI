import type { AuthUser, ProjectRecord, ProjectSpecification, ProjectType, StellarNetwork } from '../types';

// Production builds talk to the Render API directly. VITE_API_BASE_URL still
// overrides this when set in the Vercel project environment.
const PRODUCTION_API_BASE_URL = 'https://escrow-ai-nfqn.onrender.com/api';
const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD ? PRODUCTION_API_BASE_URL : '/api');

let onSessionExpired: (() => void) | null = null;

// The CSRF token lives only in memory. The API domain owns the escrowai_csrf
// cookie, so cross-site JavaScript on the web origin cannot read it. The token
// is captured from /auth/verify or restored from /auth/me after a refresh.
let csrfToken: string | null = null;

export function setCsrfToken(token: string | null | undefined): void {
  csrfToken = token || null;
}

export function onAuthExpired(cb: () => void) {
  onSessionExpired = cb;
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getCsrfToken(): string | undefined {
  return csrfToken ?? undefined;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = init?.method?.toUpperCase() ?? 'GET';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (init?.headers) {
    if (init.headers instanceof Headers) {
      init.headers.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(init.headers)) {
      for (const [key, value] of init.headers) {
        headers[key] = value;
      }
    } else {
      Object.assign(headers, init.headers);
    }
  }

  // Include CSRF token for state-changing requests (double-submit cookie pattern).
  if (STATE_CHANGING_METHODS.has(method)) {
    const token = getCsrfToken();
    if (token) {
      headers['X-CSRF-Token'] = token;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (res.status === 401) {
    // Auth bootstrap and challenge verification failures are expected for
    // signed-out visitors; only session loss on app routes should redirect.
    const skipAuthExpired =
      path === '/auth/me' || path === '/auth/verify' || path.startsWith('/auth/challenge');
    if (!skipAuthExpired) onSessionExpired?.();
    throw new Error(data.error || 'Session expired. Please sign in again.');
  }
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () =>
    request<{
      ok: boolean;
      aiProvider: { id: string; name: string; isDemo: boolean };
      databaseConfigured: boolean;
    }>('/health'),

  getMe: () => request<{ ok: boolean; user: AuthUser; csrfToken?: string }>('/auth/me'),

  getStellarConfig: () =>
    request<{
      ok: boolean;
      network: string;
      networkPassphrase: string;
      auth: {
        scheme: 'sep10';
        homeDomain: string;
        webAuthDomain: string;
        serverAccount: string;
        challengeTtlSeconds: number;
      };
    }>('/config/stellar'),

  getChallenge: (account: string) =>
    request<{
      ok: boolean;
      transaction: string;
      networkPassphrase: string;
      homeDomain: string;
      webAuthDomain: string;
      expiresAt: string;
    }>(`/auth/challenge?account=${encodeURIComponent(account)}`),

  verifyChallenge: (transaction: string) =>
    request<{ ok: boolean; user: AuthUser; csrfToken: string }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ transaction }),
    }),

  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  listProjects: () => request<{ ok: boolean; projects: ProjectRecord[] }>('/projects'),

  getProject: (projectId: string) =>
    request<{ ok: boolean; project: ProjectRecord }>(`/projects/${projectId}`),

  createProject: (input: {
    name: string;
    type: ProjectType;
    description: string;
    mainObjective: string;
    desiredFunctionality: string[];
    technicalRequirements: string[];
    constraints: string[];
    targetNetwork: StellarNetwork;
  }) =>
    request<{ ok: boolean; project: ProjectRecord }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  deleteProject: (projectId: string) =>
    request<{ ok: boolean }>(`/projects/${projectId}`, { method: 'DELETE' }),

  clarify: (projectId: string, body?: { answers?: Record<string, string>; message?: string }) =>
    request<{ ok: boolean; questions: unknown[]; reasoning: string; isDemo: boolean; project: ProjectRecord }>(
      `/projects/${projectId}/clarify`,
      { method: 'POST', body: JSON.stringify(body || {}) }
    ),

  generateSpecification: (projectId: string, answers?: Record<string, string>) =>
    request<{ ok: boolean; specification: ProjectSpecification; isDemo: boolean; project: ProjectRecord }>(
      `/projects/${projectId}/specification`,
      { method: 'POST', body: JSON.stringify({ answers: answers || {} }) }
    ),

  updateSpecification: (projectId: string, spec: ProjectSpecification) =>
    request<{ ok: boolean; specification: ProjectSpecification; project: ProjectRecord }>(
      `/projects/${projectId}/specification`,
      { method: 'PATCH', body: JSON.stringify(spec) }
    ),

  generateArchitecture: (projectId: string) =>
    request<{ ok: boolean; project: ProjectRecord }>(`/projects/${projectId}/architecture`, {
      method: 'POST',
    }),

  generateContract: (projectId: string) =>
    request<{ ok: boolean; project: ProjectRecord }>(`/projects/${projectId}/generate/contract`, {
      method: 'POST',
    }),

  generatePlugin: (projectId: string) =>
    request<{ ok: boolean; project: ProjectRecord }>(`/projects/${projectId}/generate/plugin`, {
      method: 'POST',
    }),

  runVerification: (projectId: string) =>
    request<{ ok: boolean; project: ProjectRecord }>(`/projects/${projectId}/verification/run`, {
      method: 'POST',
    }),

  explainCode: (filePath: string, content: string, projectType: ProjectType) =>
    request<{
      ok: boolean;
      data: {
        summary: string;
        keyComponents: Array<{ name: string; purpose: string }>;
        stellarNotes: string[];
      };
      isDemo: boolean;
    }>('/ai/explain', {
      method: 'POST',
      body: JSON.stringify({ filePath, content, projectType }),
    }),

  reviewCode: (files: Array<{ path: string; content: string }>, projectType: ProjectType) =>
    request<{
      ok: boolean;
      review: {
        summary: string;
        strengths: string[];
        findings: Array<{ severity: string; title: string; recommendation: string }>;
      };
      security: {
        summary: string;
        isAudit: false;
        findings: Array<{ severity: string; category: string; description: string; mitigation: string }>;
        recommendations: string[];
      };
      isDemo: boolean;
    }>('/ai/review', {
      method: 'POST',
      body: JSON.stringify({ files, projectType }),
    }),
};
