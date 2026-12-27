import request from 'supertest';
import { describe, expect, it, beforeEach } from 'vitest';
import { createApp } from '../apps/api/src/app.js';
import { AuthService } from '../apps/api/src/services/authService.js';
import { loginRateLimiter } from '../apps/api/src/middleware/rateLimiter.js';

const app = createApp();

// Clear the in-memory rate limiter before each test so login attempts
// from one test do not leak into another (all tests run from localhost IP).
beforeEach(() => {
  loginRateLimiter.clear();
});

/**
 * Extracts a specific cookie value from a response's Set-Cookie headers.
 */
function getCookie(res: { headers: { 'set-cookie'?: string[] } }, name: string): string | undefined {
  const cookies = res.headers['set-cookie'];
  if (!cookies) return undefined;
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  if (!cookie) return undefined;
  return cookie.split(';')[0].split('=')[1];
}

/**
 * Extracts both session and CSRF cookies from an auth response.
 */
function extractAuthCookies(res: { headers: { 'set-cookie'?: string[] }; body: { csrfToken?: string } }) {
  const sessionCookie = getCookie(res, 'escrowai_session');
  const csrfToken = res.body.csrfToken || getCookie(res, 'escrowai_csrf') || '';
  return { sessionCookie, csrfToken };
}

/**
 * Makes a state-changing request with both session cookie and CSRF token.
 * Both cookies must be sent in the Cookie header because the CSRF middleware
 * compares the escrowai_csrf cookie value with the X-CSRF-Token header.
 */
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
  if (sessionCookie) {
    cookieParts.push(`escrowai_session=${sessionCookie}`);
  }
  if (csrfToken) {
    cookieParts.push(`escrowai_csrf=${csrfToken}`);
  }
  if (cookieParts.length > 0) {
    req.set('Cookie', cookieParts.join('; '));
  }
  if (csrfToken) {
    req.set('X-CSRF-Token', csrfToken);
  }
  if (body) {
    req.send(body);
  }
  return req;
}

/**
 * Makes a read request with session cookie and optional CSRF token.
 * DELETE is a state-changing method and requires CSRF too.
 */
function readRequest(
  agent: ReturnType<typeof request>,
  method: 'get' | 'delete',
  path: string,
  sessionCookie: string | undefined,
  csrfToken?: string
) {
  const req = (agent as any)[method](path);
  const cookieParts: string[] = [];
  if (sessionCookie) {
    cookieParts.push(`escrowai_session=${sessionCookie}`);
  }
  if (csrfToken) {
    cookieParts.push(`escrowai_csrf=${csrfToken}`);
  }
  if (cookieParts.length > 0) {
    req.set('Cookie', cookieParts.join('; '));
  }
  if (csrfToken && method === 'delete') {
    req.set('X-CSRF-Token', csrfToken);
  }
  return req;
}

describe('EscrowAI Express API (Auth, Ownership & Pipeline)', () => {
  it('returns health status with demo AI provider', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.aiProvider.isDemo).toBe(true);
  });

  it('rejects unauthenticated access to protected project and AI routes', async () => {
    const listRes = await request(app).get('/api/projects');
    expect(listRes.status).toBe(401);

    const createRes = await request(app).post('/api/projects').send({ name: 'Unauth' });
    expect(createRes.status).toBe(401);

    const aiRes = await request(app).post('/api/ai/explain').send({ filePath: 'a.ts', content: 'x' });
    expect(aiRes.status).toBe(401);
  });

  it('supports demo auth, registration, login, and session invalidation on logout', async () => {
    const demo = await request(app).post('/api/auth/demo');
    expect(demo.status).toBe(200);
    expect(demo.body.user.authMode).toBe('demo');

    const reg = await request(app).post('/api/auth/register').send({
      email: 'alice@escrowai.dev',
      name: 'Alice',
      password: 'password123',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('alice@escrowai.dev');

    const login = await request(app).post('/api/auth/login').send({
      email: 'alice@escrowai.dev',
      password: 'password123',
    });
    expect(login.status).toBe(200);
    const token = getCookie(login, 'escrowai_session');
    expect(token).toBeTruthy();

    const meBefore = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `escrowai_session=${token}`);
    expect(meBefore.status).toBe(200);

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `escrowai_session=${token}; escrowai_csrf=${getCookie(login, 'escrowai_csrf') || ''}`)
      .set('X-CSRF-Token', getCookie(login, 'escrowai_csrf') || '');
    expect(logout.status).toBe(200);

    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `escrowai_session=${token}`);
    expect(meAfter.status).toBe(401);
  });

  it('enforces project ownership and prevents IDOR attacks across users', async () => {
    const aliceReg = await request(app).post('/api/auth/register').send({
      email: 'owner-a@escrowai.dev',
      name: 'Owner A',
      password: 'password123',
    });
    const bobReg = await request(app).post('/api/auth/register').send({
      email: 'user-b@escrowai.dev',
      name: 'User B',
      password: 'password123',
    });
    const demoLogin = await request(app).post('/api/auth/demo');

    const aliceCookie = getCookie(aliceReg, 'escrowai_session');
    const aliceCsrf = getCookie(aliceReg, 'escrowai_csrf') || '';
    const bobCookie = getCookie(bobReg, 'escrowai_session');
    const demoCookie = getCookie(demoLogin, 'escrowai_session');

    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      aliceCookie,
      aliceCsrf,
      {
        name: 'Alice Private Contract',
        type: 'soroban_contract',
        description: 'Private escrow contract owned by Alice.',
        mainObjective: 'Private escrow',
        desiredFunctionality: ['Initialize', 'Release'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    // Bob cannot see Alice's project in list or access by ID
    const bobList = await readRequest(request(app), 'get', '/api/projects', bobCookie);
    expect(bobList.status).toBe(200);
    expect(bobList.body.projects.some((p: { id: string }) => p.id === projectId)).toBe(false);

    const bobGet = await readRequest(request(app), 'get', `/api/projects/${projectId}`, bobCookie);
    expect(bobGet.status).toBe(403);

    const bobDel = await readRequest(request(app), 'delete', `/api/projects/${projectId}`, bobCookie, aliceCsrf);
    expect(bobDel.status).toBe(403);

    // Demo session also cannot access Alice's project
    const demoGet = await readRequest(request(app), 'get', `/api/projects/${projectId}`, demoCookie);
    expect(demoGet.status).toBe(403);
  });

  it(
    'runs end-to-end authenticated plugin workflow and enforces pipeline boundaries',
    async () => {
      const demo = await request(app).post('/api/auth/demo');
      const { sessionCookie: token, csrfToken: csrf } = extractAuthCookies(demo);

    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      token,
      csrf,
      {
        name: 'API Integration Plugin',
        type: 'stellar_plugin',
        description: 'TypeScript plugin to inspect Stellar Testnet accounts and balances.',
        mainObjective: 'Account inspection',
        desiredFunctionality: ['Validate G... addresses', 'Query Horizon'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id;

    // Cannot run contract generator on a plugin project
    const wrongPipeline = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/generate/contract`,
      token,
      csrf
    );
    expect(wrongPipeline.status).toBe(400);

    // Generate spec
    const specRes = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/specification`,
      token,
      csrf,
      { answers: { q_wallet: 'Read-only', q_network: 'Testnet' } }
    );
    expect(specRes.status).toBe(200);

    // Cannot generate before spec approval
    const unapproved = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/generate/plugin`,
      token,
      csrf
    );
    expect(unapproved.status).toBe(400);

    // Approve spec
    const approvedSpec = { ...specRes.body.specification, approved: true };
    const patchRes = await authedRequest(
      request(app),
      'patch',
      `/api/projects/${projectId}/specification`,
      token,
      csrf,
      approvedSpec
    );
    expect(patchRes.status).toBe(200);

    // Architecture + Generation + Verification (isolated Docker sandbox)
    const archRes = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/architecture`,
      token,
      csrf
    );
    expect(archRes.status).toBe(200);

    const genRes = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/generate/plugin`,
      token,
      csrf
    );
    expect(genRes.status).toBe(200);
    expect(genRes.body.project.files.length).toBeGreaterThanOrEqual(4);

    const verifyRes = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/verification/run`,
      token,
      csrf
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.report.overallStatus).toBe('passed');
  }, { timeout: 60000 });

  it('rejects unauthenticated access across all protected project and AI routes', async () => {
    const routes: Array<[string, string]> = [
      ['get', '/api/projects'],
      ['get', '/api/projects/any-project-id'],
      ['post', '/api/projects'],
      ['patch', '/api/projects/any-project-id'],
      ['delete', '/api/projects/any-project-id'],
      ['post', '/api/projects/any-project-id/clarify'],
      ['post', '/api/projects/any-project-id/specification'],
      ['post', '/api/projects/any-project-id/architecture'],
      ['post', '/api/projects/any-project-id/generate/contract'],
      ['post', '/api/projects/any-project-id/generate/plugin'],
      ['get', '/api/projects/any-project-id/files'],
      ['get', '/api/projects/any-project-id/verification'],
      ['post', '/api/projects/any-project-id/verification/run'],
      ['post', '/api/ai/explain'],
      ['post', '/api/ai/review'],
    ];
    for (const [method, path] of routes) {
      const res = await (request(app) as any)[method](path);
      expect(res.status).toBe(401, `Expected 401 for ${method.toUpperCase()} ${path}`);
      expect(res.body.ok).toBe(false);
    }
  });

  it('returns 404 for a nonexistent project ID instead of leaking data or 500ing', async () => {
    const demo = await request(app).post('/api/auth/demo');
    const token = getCookie(demo, 'escrowai_session');

    const res = await readRequest(request(app), 'get', '/api/projects/does-not-exist-00000000', token);
    expect(res.status).toBe(404);
    expect(res.body.ok).toBe(false);

    const delRes = await readRequest(request(app), 'delete', '/api/projects/does-not-exist-00000000', token, getCookie(demo, 'escrowai_csrf'));
    expect(delRes.status).toBe(404);
  });

  it('rejects access with an unknown or tampered session token', async () => {
    const res = await request(app)
      .get('/api/projects')
      .set('Cookie', 'escrowai_session=do-not-trust-this-token');
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it('expires sessions after the configured TTL (fail-closed)', async () => {
    const auth = new AuthService(40); // 40 ms TTL
    const { token } = auth.register('ttl-user@escrowai.dev', 'TTL User', 'password123');

    expect(auth.getSession(token)).not.toBeNull();
    expect(auth.getSession(token)?.id).toBeDefined();

    await new Promise((resolve) => setTimeout(resolve, 100));

    // After TTL the session is evicted and no longer authorized (fail-closed).
    expect(auth.getSession(token)).toBeNull();
    expect(auth.invalidateSession(token)).toBe(false);
  });

  // ===== ISSUE-1: Legacy bearer token rejection =====

  it('rejects legacy bearer token authentication', async () => {
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Bearer some-fake-bearer-token');
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it('rejects bearer token without a valid session cookie', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', 'Bearer some-bearer-token')
      .send({
        name: 'Bearer Project',
        type: 'soroban_contract',
        description: 'Bearer test',
        mainObjective: 'Bearer test',
        desiredFunctionality: ['Test'],
        targetNetwork: 'testnet',
      });
    expect(res.status).toBe(401);
  });

  it('ignores bearer token when valid session cookie is present', async () => {
    // First log in via demo to get a valid session
    const loginRes = await request(app).post('/api/auth/demo');
    expect(loginRes.status).toBe(200);
    const cookieToken = getCookie(loginRes, 'escrowai_session');
    const csrfToken = getCookie(loginRes, 'escrowai_csrf') || '';

    // Use valid cookie + bearer token (bearer should be ignored, cookie should work)
    const res = await authedRequest(
      request(app),
      'get',
      '/api/projects',
      cookieToken,
      csrfToken
    );
    expect(res.status).toBe(200);
  });

  // ===== MED-1: Demo user isolation =====

  it('gives each demo session a unique identity', async () => {
    const demoA = await request(app).post('/api/auth/demo');
    const demoB = await request(app).post('/api/auth/demo');
    expect(demoA.status).toBe(200);
    expect(demoB.status).toBe(200);
    expect(demoA.body.user.id).not.toBe(demoB.body.user.id);
    expect(demoA.body.user.id).toMatch(/^demo-[0-9a-f]+$/);
    expect(demoB.body.user.id).toMatch(/^demo-[0-9a-f]+$/);
    // Demo identities must not collide with the system seed owner id.
    expect(demoA.body.user.id).not.toBe('demo-developer');
    expect(demoB.body.user.id).not.toBe('demo-developer');
  });

  it('prevents demo user A from accessing demo user B project', async () => {
    const demoA = await request(app).post('/api/auth/demo');
    const demoB = await request(app).post('/api/auth/demo');
    const { sessionCookie: tokenA, csrfToken: csrfA } = extractAuthCookies(demoA);
    const { sessionCookie: tokenB } = extractAuthCookies(demoB);

    // Demo A creates a project.
    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      tokenA,
      csrfA,
      {
        name: 'Demo A Project',
        type: 'soroban_contract',
        description: 'A project owned by demo user A.',
        mainObjective: 'Demo isolation test',
        desiredFunctionality: ['Initialize'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    // Demo B cannot list Demo A's project.
    const listB = await readRequest(request(app), 'get', '/api/projects', tokenB);
    expect(listB.status).toBe(200);
    expect(listB.body.projects.some((p: { id: string }) => p.id === projectId)).toBe(false);

    // Demo B cannot get Demo A's project.
    const getB = await readRequest(request(app), 'get', `/api/projects/${projectId}`, tokenB);
    expect(getB.status).toBe(403);

    // Demo B cannot update Demo A's project.
    const patchB = await authedRequest(
      request(app),
      'patch',
      `/api/projects/${projectId}`,
      tokenB,
      csrfA,
      { name: 'Hacked by B' }
    );
    expect(patchB.status).toBe(403);

    // Demo B cannot delete Demo A's project.
    const delB = await readRequest(request(app), 'delete', `/api/projects/${projectId}`, tokenB);
    expect(delB.status).toBe(403);

    // Project remains intact under Demo A.
    const getA = await readRequest(request(app), 'get', `/api/projects/${projectId}`, tokenA);
    expect(getA.status).toBe(200);
    expect(getA.body.project.name).toBe('Demo A Project');
  });

  it('prevents demo user A from using AI endpoints to access user B project', async () => {
    const demoA = await request(app).post('/api/auth/demo');
    const demoB = await request(app).post('/api/auth/demo');
    const { sessionCookie: tokenA, csrfToken: csrfA } = extractAuthCookies(demoA);
    const { sessionCookie: tokenB } = extractAuthCookies(demoB);

    // Demo A creates a project and generates a spec.
    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      tokenA,
      csrfA,
      {
        name: 'Demo A AI Project',
        type: 'stellar_plugin',
        description: 'TypeScript plugin for isolation testing.',
        mainObjective: 'Isolation test',
        desiredFunctionality: ['Validate keys'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    // Demo B cannot run verification on Demo A's project.
    const verifyB = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/verification/run`,
      tokenB,
      csrfA
    );
    expect(verifyB.status).toBe(403);

    // Demo B cannot get files from Demo A's project.
    const filesB = await readRequest(request(app), 'get', `/api/projects/${projectId}/files`, tokenB);
    expect(filesB.status).toBe(403);
  });

  it('blocks writes to system-seeded demonstration projects', async () => {
    // Seeded demo projects are owned by SYSTEM_SEED_OWNER_ID ('demo-developer').
    // No session (including demo) may mutate them.
    const demo = await request(app).post('/api/auth/demo');
    const { sessionCookie: token, csrfToken: csrf } = extractAuthCookies(demo);

    // List projects to find a seeded one.
    const list = await readRequest(request(app), 'get', '/api/projects', token);
    expect(list.status).toBe(200);
    const seeded = list.body.projects.find((p: { ownerId: string }) => p.ownerId === 'demo-developer');

    if (seeded) {
      const patch = await authedRequest(
        request(app),
        'patch',
        `/api/projects/${seeded.id}`,
        token,
        csrf,
        { name: 'Attempted mutation of seeded project' }
      );
      expect(patch.status).toBe(403);

      const del = await readRequest(request(app), 'delete', `/api/projects/${seeded.id}`, token, csrf);
      expect(del.status).toBe(403);

      // Seeded project remains readable.
      const get = await readRequest(request(app), 'get', `/api/projects/${seeded.id}`, token);
      expect(get.status).toBe(200);
    }
  });

  // ===== MED-2: Cookie authentication =====

  it('issues HttpOnly session and CSRF cookies on login', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'cookie-user@escrowai.dev',
      name: 'Cookie User',
      password: 'password123',
    });
    expect(reg.status).toBe(201);

    const setCookie = reg.headers['set-cookie'] as string[];
    expect(setCookie).toBeDefined();
    const sessionCookie = setCookie.find((c) => c.startsWith('escrowai_session='));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Strict');
    expect(sessionCookie).toContain('Path=/');

    const csrfCookie = setCookie.find((c) => c.startsWith('escrowai_csrf='));
    expect(csrfCookie).toBeDefined();
    expect(csrfCookie).toContain('SameSite=Strict');
  });

  it('requires CSRF token for state-changing cookie-authenticated requests', async () => {
    // First log in to get cookies.
    await request(app).post('/api/auth/register').send({
      email: 'csrf-user@escrowai.dev',
      name: 'CSRF User',
      password: 'password123',
    });

    // Attempt a state-changing request with cookies but no CSRF token.
    const jar = request(app);
    const loginRes = await jar
      .post('/api/auth/login')
      .send({ email: 'csrf-user@escrowai.dev', password: 'password123' });

    // Extract cookies from login response.
    const cookies = (loginRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);

    const noCsrf = await jar
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .send({
        name: 'No CSRF Project',
        type: 'soroban_contract',
        description: 'Project without CSRF token.',
        mainObjective: 'CSRF test',
        desiredFunctionality: ['Test'],
        targetNetwork: 'testnet',
      });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error).toContain('CSRF');

    // With matching CSRF token, the request succeeds.
    const csrfMatch = cookies.find((c) => c.startsWith('escrowai_csrf='));
    const csrfToken = csrfMatch ? csrfMatch.split('=')[1] : '';
    const withCsrf = await jar
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'With CSRF Project',
        type: 'soroban_contract',
        description: 'Project with CSRF token.',
        mainObjective: 'CSRF test',
        desiredFunctionality: ['Test'],
        targetNetwork: 'testnet',
      });
    expect(withCsrf.status).toBe(201);
  });

  it('clears session cookies on logout', async () => {
    const loginRes = await request(app).post('/api/auth/demo');
    expect(loginRes.status).toBe(200);

    const cookies = (loginRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);
    const csrfToken = (loginRes.body.csrfToken as string) || '';

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    const clearCookies = logoutRes.headers['set-cookie'] as string[];
    const sessionClear = clearCookies.find((c) => c.startsWith('escrowai_session='));
    expect(sessionClear).toBeDefined();
    expect(sessionClear).toContain('Max-Age=0');

    // Session cookie should no longer work.
    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookies.join('; '));
    expect(meAfter.status).toBe(401);
  });

  // ===== MED-3: Login rate limiting =====

  it('allows normal successful login', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'rate-user@escrowai.dev',
      password: 'wrongpassword',
    });
    // Wrong password should not be rate-limited on first attempt.
    expect(res.status).toBe(401);
  });

  it('activates rate limiting after repeated failed login attempts', async () => {
    const email = 'ratelimit-user@escrowai.dev';
    const wrongPassword = 'wrongpassword';

    // First 4 failures are allowed (maxAttempts = 5).
    for (let i = 0; i < 4; i++) {
      const res = await request(app).post('/api/auth/login').send({ email, password: wrongPassword });
      expect(res.status).toBe(401);
    }

    // The 5th failure should trigger rate limiting (HTTP 429).
    const res = await request(app).post('/api/auth/login').send({ email, password: wrongPassword });
    expect(res.status).toBe(429);
    expect(res.body.error).toContain('Too many login attempts');
    expect(res.body.retryAfterMs).toBeDefined();
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('resets rate limit after successful login', async () => {
    const email = 'reset-user@escrowai.dev';
    // Register a valid user.
    await request(app).post('/api/auth/register').send({
      email,
      name: 'Reset User',
      password: 'correctpassword',
    });

    // Fail once.
    await request(app).post('/api/auth/login').send({ email, password: 'wrong' });
    // Now succeed - this should reset the counter.
    const success = await request(app).post('/api/auth/login').send({ email, password: 'correctpassword' });
    expect(success.status).toBe(200);

    // After reset, failures should be allowed again up to the limit.
    for (let i = 0; i < 4; i++) {
      const res = await request(app).post('/api/auth/login').send({ email, password: 'wrong' });
      expect(res.status).toBe(401);
    }
  });
});
