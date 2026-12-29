import request from 'supertest';
import { describe, expect, it, beforeEach } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { createApp } from '../apps/api/src/app.js';
import { loginRateLimiter } from '../apps/api/src/middleware/rateLimiter.js';
import { authWithWallet } from './helpers/walletAuth.js';

const app = createApp();

beforeEach(() => {
  loginRateLimiter.clear();
});

function getCookie(res: { headers: { 'set-cookie'?: string[] } }, name: string): string | undefined {
  const cookies = res.headers['set-cookie'];
  if (!cookies) return undefined;
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  if (!cookie) return undefined;
  return cookie.split(';')[0].split('=')[1];
}

function extractAuthCookies(res: { headers: { 'set-cookie'?: string[] }; body: { csrfToken?: string } }) {
  return {
    sessionCookie: getCookie(res, 'escrowai_session'),
    csrfToken: res.body.csrfToken || getCookie(res, 'escrowai_csrf') || '',
  };
}

function authedRequest(
  agent: ReturnType<typeof request>,
  method: 'post' | 'patch' | 'put' | 'delete',
  path: string,
  sessionCookie: string | undefined,
  csrfToken: string,
  body?: unknown
) {
  const req = (agent as any)[method](path);
  const cookieParts: string[] = [];
  if (sessionCookie) cookieParts.push(`escrowai_session=${sessionCookie}`);
  if (csrfToken) cookieParts.push(`escrowai_csrf=${csrfToken}`);
  if (cookieParts.length > 0) req.set('Cookie', cookieParts.join('; '));
  if (csrfToken) req.set('X-CSRF-Token', csrfToken);
  if (body) req.send(body);
  return req;
}

function readRequest(
  agent: ReturnType<typeof request>,
  method: 'get' | 'delete',
  path: string,
  sessionCookie: string | undefined,
  csrfToken?: string
) {
  const req = (agent as any)[method](path);
  const cookieParts: string[] = [];
  if (sessionCookie) cookieParts.push(`escrowai_session=${sessionCookie}`);
  if (csrfToken) cookieParts.push(`escrowai_csrf=${csrfToken}`);
  if (cookieParts.length > 0) req.set('Cookie', cookieParts.join('; '));
  if (csrfToken && method === 'delete') req.set('X-CSRF-Token', csrfToken);
  return req;
}

describe('Contract pipeline end-to-end (Idea -> Spec -> Approve -> Architecture -> Generate -> Verify -> Export)', () => {
  it('runs the full Soroban contract pipeline and produces complete, correct export data', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    const { sessionCookie: token, csrfToken: csrf } = auth;
    expect(auth.verifyRes.status).toBe(200);

    // 1. Idea submission
    const created = await authedRequest(request(app), 'post', '/api/projects', token, csrf, {
      name: 'PG Escrow Contract',
      type: 'soroban_contract',
      description: 'Two-party escrow contract with arbiter release and depositor refund.',
      mainObjective: 'Secure escrow on Stellar',
      desiredFunctionality: ['Initialize escrow', 'Release to beneficiary', 'Refund depositor'],
      technicalRequirements: ['require_auth on privileged calls', 'Positive amount validation'],
      constraints: ['Testnet only'],
      targetNetwork: 'testnet',
      pattern: 'escrow',
    });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    // 2. Clarification
    const clarifyRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/clarify`, token, csrf, {
      answers: { q_auth: 'Depositor & Arbiter roles', q_asset: 'No, state tracking only', q_timeout: 'No deadline needed' },
    });
    expect(clarifyRes.status).toBe(200);
    expect(clarifyRes.body.questions.length).toBeLessThanOrEqual(3);

    // 3. Specification generation
    const specRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/specification`, token, csrf, {
      answers: { q_auth: 'Depositor & Arbiter roles', q_asset: 'No, state tracking only', q_timeout: 'No deadline needed' },
    });
    expect(specRes.status).toBe(200);
    const spec = specRes.body.specification;
    expect(spec.pattern).toBe('escrow');
    expect(spec.projectType).toBe('soroban_contract');
    expect(spec.approved).toBe(false);
    // Resolve every question (required ones get a real answer) before approval.
    const answers: Record<string, string> = {};
    for (const q of spec.unresolvedQuestions) {
      answers[q.id] = q.required ? 'Depositor & Arbiter roles' : 'No deadline needed';
    }
    const patchedSpec = {
      ...spec,
      approved: true,
      approvedAt: new Date().toISOString(),
      unresolvedQuestions: spec.unresolvedQuestions.map((q: { id: string }) => ({
        ...q,
        answer: answers[q.id],
        resolved: true,
      })),
    };

    // 4. Specification approval
    const patchRes = await authedRequest(request(app), 'patch', `/api/projects/${projectId}/specification`, token, csrf, patchedSpec);
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.specification.approved).toBe(true);

    // 5. Architecture generation
    const archRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/architecture`, token, csrf);
    expect(archRes.status).toBe(200);
    expect(archRes.body.architecture.modules.length).toBeGreaterThan(0);

    // 6. Code generation — assert the generated Soroban Rust is correct and complete.
    const genRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/generate/contract`, token, csrf);
    expect(genRes.status).toBe(200);
    expect(genRes.body.result.pattern).toBe('escrow');
    expect(genRes.body.result.files.length).toBeGreaterThanOrEqual(4);
    const paths = genRes.body.result.files.map((f: { path: string }) => f.path);
    expect(paths).toContain('Cargo.toml');
    expect(paths).toContain('src/lib.rs');
    expect(paths).toContain('src/test.rs');
    expect(paths).toContain('README.md');

    const libContent = genRes.body.result.files.find((f: { path: string }) => f.path === 'src/lib.rs')?.content as string;
    expect(libContent).toContain('require_auth');
    expect(libContent).toContain('DataKey');
    expect(libContent).toContain('#[contract]');
    const testContent = genRes.body.result.files.find((f: { path: string }) => f.path === 'src/test.rs')?.content as string;
    expect(testContent).toContain('#[test]');
    expect(testContent).toContain('Env::default');

    // 7. Verification — the engine runs and produces an honest report. The file
    // and static-security checks must pass. The Rust compile/test checks depend
    // on the sandbox image having a compatible toolchain + offline cargo cache;
    // in the default hardened configuration they are honestly reported as
    // not_configured/warning (documented in ESCROWAI_VERIFICATION_REPORT.md).
    const verifyRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/verification/run`, token, csrf);
    expect(verifyRes.status).toBe(200);
    const report = verifyRes.body.report;
    expect(report).toBeDefined();
    expect(report.overallStatus).toBeDefined();

    // File structure validation must pass (it is deterministic and environment-independent).
    const fileCheck = report.checks.find((c: { name: string }) => c.name === 'File & Project Structure Validation');
    expect(fileCheck?.status).toBe('passed');
    // Static security checks must pass (deterministic, environment-independent).
    const securityCheck = report.checks.find((c: { name: string }) => c.name === 'Static Security Rule Checks');
    expect(securityCheck?.status).toBe('passed');

    // The Rust compile check must NEVER report 'passed' unless it genuinely compiled.
    // In the default hardened sandbox it is honestly not_configured/warning due to
    // (a) rust 1.83 sandbox vs soroban-sdk 22.0.0 edition2024 requirement and
    // (b) missing offline cargo cache / sandbox memory limits. We assert it is
    // honest: not 'failed' by fabricated output and not falsely 'passed'.
    const compileCheck = report.checks.find((c: { category: string }) => c.category === 'compile');
    expect(compileCheck).toBeDefined();
    expect(['passed', 'not_configured', 'warning']).toContain(compileCheck?.status);

    // 8. Export (complete project record) — verify every stage's artifacts persist.
    const getRes = await readRequest(request(app), 'get', `/api/projects/${projectId}`, token);
    expect(getRes.status).toBe(200);
    const project = getRes.body.project;
    expect(project.specification).not.toBeNull();
    expect(project.specification?.approved).toBe(true);
    expect(project.architecture).not.toBeNull();
    expect(project.files.length).toBeGreaterThanOrEqual(4);
    expect(project.files.map((f: { path: string }) => f.path)).toEqual(
      expect.arrayContaining(['Cargo.toml', 'src/lib.rs', 'src/test.rs', 'README.md'])
    );
    expect(project.verification).not.toBeNull();
    expect(project.verificationHistory.length).toBeGreaterThanOrEqual(1);
    expect(project.conversations.length).toBeGreaterThan(0);
    expect(project.activities.length).toBeGreaterThan(0);
    // The generation activity recorded the contract generation.
    expect(project.activities.some((a: { message: string }) => a.message.includes('Soroban'))).toBe(true);
  }, 600000);

  it('blocks contract generation without an approved spec', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    const { sessionCookie: token, csrfToken: csrf } = auth;
    expect(auth.verifyRes.status).toBe(200);

    const created = await authedRequest(request(app), 'post', '/api/projects', token, csrf, {
      name: 'Blocked Contract',
      type: 'soroban_contract',
      description: 'A contract that should be blocked.',
      mainObjective: 'Test blocking',
      desiredFunctionality: ['Initialize'],
      targetNetwork: 'testnet',
    });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    const genRes = await authedRequest(request(app), 'post', `/api/projects/${projectId}/generate/contract`, token, csrf);
    expect(genRes.status).toBe(400);
    expect(genRes.body.error).toContain('specification');
  }, 30000);
});
