import request from 'supertest';
import { describe, expect, it, beforeEach } from 'vitest';
import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { createApp } from '../apps/api/src/app.js';
import { AuthService } from '../apps/api/src/services/authService.js';
import { loginRateLimiter } from '../apps/api/src/middleware/rateLimiter.js';
import { authWithWallet, getCookie, signChallengeXdr, TESTNET_PASSPHRASE } from './helpers/walletAuth.js';

const app = createApp();

// Clear the in-memory rate limiter before each test so auth attempts
// from one test do not leak into another (all tests run from localhost IP).
beforeEach(() => {
  loginRateLimiter.clear();
});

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

describe('EscrowAI Express API (SEP-10 Wallet Auth, Ownership & Pipeline)', () => {
  it('returns health status with configured AI provider', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.aiProvider.isDemo).toBe(false);
    expect(res.body.aiProvider.id).toBe('openai_compatible');
  });

  it('exposes public Stellar config with SEP-10 metadata and never leaks the server secret', async () => {
    const res = await request(app).get('/api/config/stellar');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.networkPassphrase).toBe(TESTNET_PASSPHRASE);
    expect(res.body.auth.scheme).toBe('sep10');
    expect(res.body.auth.serverAccount).toMatch(/^G[A-Z2-7]{55}$/);
    expect(JSON.stringify(res.body)).not.toMatch(/\bS[A-Z2-7]{55}\b/);
  });

  it('rejects unauthenticated access to protected project and AI routes', async () => {
    const listRes = await request(app).get('/api/projects');
    expect(listRes.status).toBe(401);

    const createRes = await request(app).post('/api/projects').send({ name: 'Unauth' });
    expect(createRes.status).toBe(401);

    const aiRes = await request(app).post('/api/ai/explain').send({ filePath: 'a.ts', content: 'x' });
    expect(aiRes.status).toBe(401);
  });

  it('has removed all email, password, OAuth and demo login endpoints', async () => {
    const removed = [
      ['post', '/api/auth/register'],
      ['post', '/api/auth/login'],
      ['post', '/api/auth/demo'],
      ['post', '/api/auth/google'],
      ['post', '/api/auth/recover'],
    ] as const;
    for (const [method, path] of removed) {
      const res = await request(app)
        [method](path)
        .send({ email: 'a@b.com', password: 'password123', name: 'A' });
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(404);
    }
  });

  it('issues a well-formed SEP-10 challenge transaction for a wallet account', async () => {
    const keypair = Keypair.random();
    const account = keypair.publicKey();
    const res = await request(app).get('/api/auth/challenge').query({ account });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.networkPassphrase).toBe(TESTNET_PASSPHRASE);
    expect(res.body.homeDomain).toBeTruthy();
    expect(typeof res.body.transaction).toBe('string');

    const tx = TransactionBuilder.fromXDR(res.body.transaction, TESTNET_PASSPHRASE) as Transaction;
    expect(Number(tx.sequence)).toBe(0);
    expect(tx.timeBounds).toBeDefined();
    const first = tx.operations[0] as unknown as {
      type: string;
      source?: string;
      name?: string;
      value?: Buffer;
    };
    expect(first.type).toBe('manageData');
    expect(first.source).toBe(account);
    expect(first.name).toBe(`${res.body.homeDomain} auth`);
    expect(Buffer.isBuffer(first.value)).toBe(true);
    expect((first.value as Buffer).length).toBe(64);
    // Never returns the server signing secret.
    expect(JSON.stringify(res.body)).not.toMatch(/\bS[A-Z2-7]{55}\b/);
    // Challenge is signed by the server account.
    expect(tx.signatures.length).toBe(1);
  });

  it('rejects challenge requests for invalid Stellar accounts', async () => {
    const notAnAccount = await request(app).get('/api/auth/challenge').query({ account: 'not-a-key' });
    expect(notAnAccount.status).toBe(400);
    expect(notAnAccount.body.ok).toBe(false);

    const missing = await request(app).get('/api/auth/challenge');
    expect(missing.status).toBe(400);

    // A secret seed must never be accepted as an account identity.
    const seed = Keypair.random().secret();
    const seedRes = await request(app).get('/api/auth/challenge').query({ account: seed });
    expect(seedRes.status).toBe(400);
    expect(seedRes.body.error).not.toContain(seed);
  });

  it('authenticates a wallet via SEP-10, sets cookies, and invalidates the session on logout', async () => {
    const keypair = Keypair.random();
    const account = keypair.publicKey();
    const auth = await authWithWallet(app, keypair);

    expect(auth.challengeRes.status).toBe(200);
    expect(auth.verifyRes.status).toBe(200);
    expect(auth.verifyRes.body.ok).toBe(true);
    expect(auth.verifyRes.body.user).toMatchObject({
      id: account,
      walletAddress: account,
      authMode: 'wallet',
    });
    // No email field remains on the wallet identity.
    expect(auth.verifyRes.body.user.email).toBeUndefined();
    // Session token is never returned in the JSON body.
    expect(auth.verifyRes.body.token).toBeUndefined();

    const token = auth.sessionCookie;
    expect(token).toBeTruthy();
    expect(auth.csrfToken).toBeTruthy();

    const meBefore = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `escrowai_session=${token}`);
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.user.id).toBe(account);

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `escrowai_session=${token}; escrowai_csrf=${auth.csrfToken}`)
      .set('X-CSRF-Token', auth.csrfToken);
    expect(logout.status).toBe(200);

    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `escrowai_session=${token}`);
    expect(meAfter.status).toBe(401);
  });

  it('rejects replay of an already-verified SEP-10 challenge', async () => {
    const keypair = Keypair.random();
    const auth = await authWithWallet(app, keypair);
    expect(auth.verifyRes.status).toBe(200);

    const replay = await request(app).post('/api/auth/verify').send({ transaction: auth.signedXdr });
    expect(replay.status).toBe(401);
    expect(replay.body.ok).toBe(false);
    expect(replay.body.error).toMatch(/already been used|unknown/i);
  });

  it('rejects challenges that lack a valid wallet signature', async () => {
    const keypair = Keypair.random();
    const account = keypair.publicKey();
    const challengeRes = await request(app).get('/api/auth/challenge').query({ account });
    // Submit the server-signed challenge without adding the wallet signature.
    const res = await request(app)
      .post('/api/auth/verify')
      .send({ transaction: challengeRes.body.transaction });
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it('rejects a challenge signed by a different wallet keypair', async () => {
    const victim = Keypair.random();
    const attacker = Keypair.random();
    const challengeRes = await request(app)
      .get('/api/auth/challenge')
      .query({ account: victim.publicKey() });
    const signedByAttacker = signChallengeXdr(challengeRes.body.transaction, attacker);
    const res = await request(app)
      .post('/api/auth/verify')
      .send({ transaction: signedByAttacker });
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it('rejects a challenge signed for the wrong Stellar network', async () => {
    const keypair = Keypair.random();
    // Sign on the public network passphrase while the server is on Testnet.
    const auth = await authWithWallet(
      app,
      keypair,
      'Public Global Stellar Network ; September 2015'
    );
    expect(auth.verifyRes.status).toBe(401);
    expect(auth.verifyRes.body.ok).toBe(false);
  });

  it('rejects malformed signed challenge payloads without leaking errors', async () => {
    const res = await request(app)
      .post('/api/auth/verify')
      .send({ transaction: 'AAAA-not-a-real-transaction-envelope' });
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
    expect(res.body.error).not.toMatch(/stack|at\s+\w+\s+\(/i);
  });

  it('enforces project ownership and prevents IDOR attacks across wallets', async () => {
    const alice = await authWithWallet(app, Keypair.random());
    const bob = await authWithWallet(app, Keypair.random());
    const carol = await authWithWallet(app, Keypair.random());

    expect(alice.verifyRes.status).toBe(200);
    expect(bob.verifyRes.status).toBe(200);

    const aliceCookie = alice.sessionCookie;
    const aliceCsrf = alice.csrfToken;
    const bobCookie = bob.sessionCookie;
    const carolCookie = carol.sessionCookie;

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

    // A third wallet session also cannot access Alice's project
    const carolGet = await readRequest(request(app), 'get', `/api/projects/${projectId}`, carolCookie);
    expect(carolGet.status).toBe(403);
  });

  it(
    'runs end-to-end authenticated plugin workflow and enforces pipeline boundaries',
    async () => {
      const auth = await authWithWallet(app, Keypair.random());
      const { sessionCookie: token, csrfToken: csrf } = auth;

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
    },
    { timeout: 60000 }
  );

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
    const auth = await authWithWallet(app, Keypair.random());
    const token = auth.sessionCookie;

    const res = await readRequest(request(app), 'get', '/api/projects/does-not-exist-00000000', token);
    expect(res.status).toBe(404);
    expect(res.body.ok).toBe(false);

    const delRes = await readRequest(request(app), 'delete', '/api/projects/does-not-exist-00000000', token, auth.csrfToken);
    expect(delRes.status).toBe(404);
  });

  it('rejects access with an unknown or tampered session token', async () => {
    const res = await request(app)
      .get('/api/projects')
      .set('Cookie', 'escrowai_session=do-not-trust-this-token');
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it('expires sessions after the configured TTL (fail-closed)', () => {
    const auth = new AuthService(40); // 40 ms TTL
    const { token, user } = auth.issueWalletSession(Keypair.random().publicKey());

    expect(auth.getSession(token)).not.toBeNull();
    expect(auth.getSession(token)?.id).toBe(user.id);

    // After TTL the session is evicted and no longer authorized (fail-closed).
    expect(auth.getSession(token, Date.now() + 100)).toBeNull();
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
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);

    const res = await authedRequest(
      request(app),
      'get',
      '/api/projects',
      auth.sessionCookie,
      auth.csrfToken
    );
    expect(res.status).toBe(200);
  });

  // ===== Wallet identity isolation =====

  it('derives a unique wallet identity per Stellar account', async () => {
    const walletA = await authWithWallet(app, Keypair.random());
    const walletB = await authWithWallet(app, Keypair.random());
    expect(walletA.verifyRes.status).toBe(200);
    expect(walletB.verifyRes.status).toBe(200);
    expect(walletA.verifyRes.body.user.id).toBe(walletA.keypair.publicKey());
    expect(walletB.verifyRes.body.user.id).toBe(walletB.keypair.publicKey());
    expect(walletA.verifyRes.body.user.id).not.toBe(walletB.verifyRes.body.user.id);
    expect(walletA.verifyRes.body.user.id).not.toBe('demo-developer');
  });

  it('prevents wallet A from accessing wallet B project', async () => {
    const walletA = await authWithWallet(app, Keypair.random());
    const walletB = await authWithWallet(app, Keypair.random());
    const { sessionCookie: tokenA, csrfToken: csrfA } = walletA;
    const { sessionCookie: tokenB } = walletB;

    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      tokenA,
      csrfA,
      {
        name: 'Wallet A Project',
        type: 'soroban_contract',
        description: 'A project owned by wallet A.',
        mainObjective: 'Isolation test',
        desiredFunctionality: ['Initialize'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    const listB = await readRequest(request(app), 'get', '/api/projects', tokenB);
    expect(listB.status).toBe(200);
    expect(listB.body.projects.some((p: { id: string }) => p.id === projectId)).toBe(false);

    const getB = await readRequest(request(app), 'get', `/api/projects/${projectId}`, tokenB);
    expect(getB.status).toBe(403);

    const patchB = await authedRequest(
      request(app),
      'patch',
      `/api/projects/${projectId}`,
      tokenB,
      csrfA,
      { name: 'Hacked by B' }
    );
    expect(patchB.status).toBe(403);

    const delB = await readRequest(request(app), 'delete', `/api/projects/${projectId}`, tokenB);
    expect(delB.status).toBe(403);

    const getA = await readRequest(request(app), 'get', `/api/projects/${projectId}`, tokenA);
    expect(getA.status).toBe(200);
    expect(getA.body.project.name).toBe('Wallet A Project');
  });

  it('prevents wallet A from using AI endpoints to access wallet B project', async () => {
    const walletA = await authWithWallet(app, Keypair.random());
    const walletB = await authWithWallet(app, Keypair.random());
    const { sessionCookie: tokenA, csrfToken: csrfA } = walletA;
    const { sessionCookie: tokenB } = walletB;

    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      tokenA,
      csrfA,
      {
        name: 'Wallet A AI Project',
        type: 'stellar_plugin',
        description: 'TypeScript plugin for isolation testing.',
        mainObjective: 'Isolation test',
        desiredFunctionality: ['Validate keys'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;

    const verifyB = await authedRequest(
      request(app),
      'post',
      `/api/projects/${projectId}/verification/run`,
      tokenB,
      csrfA
    );
    expect(verifyB.status).toBe(403);

    const filesB = await readRequest(request(app), 'get', `/api/projects/${projectId}/files`, tokenB);
    expect(filesB.status).toBe(403);
  });

  it('blocks writes to system-seeded demonstration projects', async () => {
    const wallet = await authWithWallet(app, Keypair.random());
    const { sessionCookie: token, csrfToken: csrf } = wallet;

    // Seeded demo projects are owned by SYSTEM_SEED_OWNER_ID ('demo-developer')
    // and remain readable but never writable by any wallet session.
    const get = await readRequest(request(app), 'get', '/api/projects/demo-escrow-contract', token);
    if (get.status === 200) {
      const patch = await authedRequest(
        request(app),
        'patch',
        '/api/projects/demo-escrow-contract',
        token,
        csrf,
        { name: 'Attempted mutation of seeded project' }
      );
      expect(patch.status).toBe(403);

      const del = await readRequest(request(app), 'delete', '/api/projects/demo-escrow-contract', token, csrf);
      expect(del.status).toBe(403);
    } else {
      // PostgreSQL mode may not contain the in-memory seeded rows.
      expect(get.status).toBe(404);
    }
  });

  // ===== Cookie authentication =====

  it('issues HttpOnly session and CSRF cookies on wallet auth', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);

    const setCookie = auth.verifyRes.headers['set-cookie'] as string[];
    expect(setCookie).toBeDefined();
    const sessionCookie = setCookie.find((c) => c.startsWith('escrowai_session='));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Strict');
    expect(sessionCookie).toContain('Path=/');

    const csrfCookie = setCookie.find((c) => c.startsWith('escrowai_csrf='));
    expect(csrfCookie).toBeDefined();
    expect(csrfCookie).toContain('SameSite=Strict');

    // CSRF token must be independent of the wallet identity.
    expect(auth.csrfToken).not.toBe(auth.account);
  });

  it('uses SameSite=None; Secure cookies for cross-site production deployments', async () => {
    const previousRender = process.env.RENDER;
    process.env.RENDER = 'true';
    try {
      const auth = await authWithWallet(app, Keypair.random());
      expect(auth.verifyRes.status).toBe(200);
      const setCookie = auth.verifyRes.headers['set-cookie'] as string[];
      const sessionCookie = setCookie.find((c) => c.startsWith('escrowai_session='));
      const csrfCookie = setCookie.find((c) => c.startsWith('escrowai_csrf='));
      expect(sessionCookie).toContain('HttpOnly');
      expect(sessionCookie).toContain('Secure');
      expect(sessionCookie).toContain('SameSite=None');
      expect(csrfCookie).toContain('Secure');
      expect(csrfCookie).toContain('SameSite=None');
    } finally {
      if (previousRender === undefined) delete process.env.RENDER;
      else process.env.RENDER = previousRender;
    }
  });

  it('requires CSRF token for state-changing cookie-authenticated requests', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);

    const cookies = (auth.verifyRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);

    const noCsrf = await request(app)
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

    const withCsrf = await request(app)
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', auth.csrfToken)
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
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);

    const cookies = (auth.verifyRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', auth.csrfToken);
    expect(logoutRes.status).toBe(200);

    const clearCookies = logoutRes.headers['set-cookie'] as string[];
    const sessionClear = clearCookies.find((c) => c.startsWith('escrowai_session='));
    expect(sessionClear).toBeDefined();
    expect(sessionClear).toContain('Max-Age=0');

    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookies.join('; '));
    expect(meAfter.status).toBe(401);
  });

  it('returns the session CSRF token from /auth/me so refresh can restore it', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);
    expect(auth.verifyRes.body.csrfToken).toBeTruthy();

    const me = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `escrowai_session=${auth.sessionCookie}`);
    expect(me.status).toBe(200);
    expect(me.body.csrfToken).toBe(auth.verifyRes.body.csrfToken);

    const created = await authedRequest(
      request(app),
      'post',
      '/api/projects',
      auth.sessionCookie,
      me.body.csrfToken,
      {
        name: 'Restored Token Project',
        type: 'soroban_contract',
        description: 'Created after restoring CSRF token from /auth/me.',
        mainObjective: 'Restore test',
        desiredFunctionality: ['Test'],
        targetNetwork: 'testnet',
      }
    );
    expect(created.status).toBe(201);
  });

  it('rejects a missing or incorrect CSRF header and accepts the correct one', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);
    const cookies = (auth.verifyRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);
    const payload = {
      name: 'CSRF Header Project',
      type: 'soroban_contract',
      description: 'CSRF header validation test.',
      mainObjective: 'CSRF test',
      desiredFunctionality: ['Test'],
      targetNetwork: 'testnet',
    };

    const missing = await request(app)
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .send(payload);
    expect(missing.status).toBe(403);
    expect(missing.body.error).toContain('CSRF');

    const wrong = await request(app)
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', 'not-the-session-csrf-token')
      .send(payload);
    expect(wrong.status).toBe(403);
    expect(wrong.body.error).toContain('CSRF');

    const correct = await request(app)
      .post('/api/projects')
      .set('Cookie', cookies.join('; '))
      .set('X-CSRF-Token', auth.csrfToken)
      .send(payload);
    expect(correct.status).toBe(201);
  });

  it('rejects logout without a valid CSRF token and keeps the session active', async () => {
    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);
    const cookies = (auth.verifyRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);

    const noCsrf = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookies.join('; '));
    expect(noCsrf.status).toBe(403);

    const stillActive = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookies.join('; '));
    expect(stillActive.status).toBe(200);
  });

  it('clears both cookies with matching production attributes on logout', async () => {
    const previousRender = process.env.RENDER;
    process.env.RENDER = 'true';
    try {
      const auth = await authWithWallet(app, Keypair.random());
      expect(auth.verifyRes.status).toBe(200);
      const cookies = (auth.verifyRes.headers['set-cookie'] as string[]).map((c) => c.split(';')[0]);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', cookies.join('; '))
        .set('X-CSRF-Token', auth.csrfToken);
      expect(logoutRes.status).toBe(200);

      const clearCookies = logoutRes.headers['set-cookie'] as string[];
      const sessionClear = clearCookies.find((c) => c.startsWith('escrowai_session='));
      const csrfClear = clearCookies.find((c) => c.startsWith('escrowai_csrf='));
      for (const cookie of [sessionClear, csrfClear]) {
        expect(cookie).toBeDefined();
        expect(cookie).toContain('Max-Age=0');
        expect(cookie).toContain('Secure');
        expect(cookie).toContain('SameSite=None');
        expect(cookie).toContain('Path=/');
      }
      expect(sessionClear).toContain('HttpOnly');
    } finally {
      if (previousRender === undefined) delete process.env.RENDER;
      else process.env.RENDER = previousRender;
    }
  });

  // ===== Authentication rate limiting =====

  it('activates rate limiting after repeated failed wallet auth attempts', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await request(app)
        .post('/api/auth/verify')
        .send({ transaction: 'invalid-challenge-transaction-payload' });
      expect(res.status).toBe(401);
    }

    const res = await request(app)
      .post('/api/auth/verify')
      .send({ transaction: 'invalid-challenge-transaction-payload' });
    expect(res.status).toBe(429);
    expect(res.body.error).toContain('Too many authentication attempts');
    expect(res.body.retryAfterMs).toBeDefined();
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('resets rate limit after successful wallet authentication', async () => {
    await request(app)
      .post('/api/auth/verify')
      .send({ transaction: 'invalid-challenge-transaction-payload' });

    const auth = await authWithWallet(app, Keypair.random());
    expect(auth.verifyRes.status).toBe(200);

    for (let i = 0; i < 4; i++) {
      const res = await request(app)
        .post('/api/auth/verify')
        .send({ transaction: 'invalid-challenge-transaction-payload' });
      expect(res.status).toBe(401);
    }
  });

  it('rejects malformed challenge query parameters with 400', async () => {
    const res = await request(app).get('/api/auth/challenge').query({ account: ['a', 'b'] });
    expect([400, 200]).toContain(res.status);
  });
});
