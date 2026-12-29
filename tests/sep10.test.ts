import { describe, expect, it } from 'vitest';
import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import {
  Sep10Error,
  Sep10Service,
  normalizeEnvSecret,
  resolveServerKeypair,
} from '../apps/api/src/services/sep10Service.js';
import { AuthService } from '../apps/api/src/services/authService.js';
import { NETWORK_PASSPHRASES } from '../apps/api/src/config/env.js';
import { signChallengeXdr } from './helpers/walletAuth.js';

const TESTNET = NETWORK_PASSPHRASES.testnet;

function makeService(overrides: Partial<ConstructorParameters<typeof Sep10Service>[0]> = {}) {
  return new Sep10Service({
    serverKeypair: Keypair.random(),
    homeDomain: 'escrowai.test',
    webAuthDomain: 'api.escrowai.test',
    networkPassphrase: TESTNET,
    challengeTtlSeconds: 300,
    ...overrides,
  });
}

describe('SEP-10 authentication service', () => {
  it('builds a spec-compliant challenge transaction', () => {
    const service = makeService();
    const client = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());

    expect(challenge.networkPassphrase).toBe(TESTNET);
    expect(challenge.homeDomain).toBe('escrowai.test');

    const tx = TransactionBuilder.fromXDR(challenge.transaction, TESTNET) as Transaction;
    expect(Number(tx.sequence)).toBe(0);
    expect(tx.source).toBe(service.serverAccount);
    expect(tx.timeBounds?.minTime).toBeDefined();
    expect(tx.timeBounds?.maxTime).toBeDefined();
    expect(tx.signatures.length).toBe(1);

    const ops = tx.operations as unknown as Array<{
      type: string;
      source?: string;
      name?: string;
      value?: Buffer;
    }>;
    expect(ops.length).toBe(2);
    expect(ops[0].type).toBe('manageData');
    expect(ops[0].source).toBe(client.publicKey());
    expect(ops[0].name).toBe('escrowai.test auth');
    expect(ops[0].value?.length).toBe(64);
    expect(ops[1].type).toBe('manageData');
    expect(ops[1].source).toBe(service.serverAccount);
    expect(ops[1].name).toBe('web_auth_domain');
    expect(ops[1].value?.toString()).toBe('api.escrowai.test');
  });

  it('verifies a correctly signed challenge and consumes it exactly once', () => {
    const service = makeService();
    const client = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());
    const signed = signChallengeXdr(challenge.transaction, client);

    expect(service.pendingChallengeCount()).toBe(1);
    expect(service.verifyChallenge(signed)).toEqual({ account: client.publicKey() });
    expect(service.pendingChallengeCount()).toBe(0);

    expect(() => service.verifyChallenge(signed)).toThrow(Sep10Error);
    expect(() => service.verifyChallenge(signed)).toThrow(/already been used|unknown/i);
  });

  it('rejects unsigned and server-only signed challenges', () => {
    const service = makeService();
    const client = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());

    expect(() => service.verifyChallenge(challenge.transaction)).toThrow(Sep10Error);

    const serverOnly = TransactionBuilder.fromXDR(challenge.transaction, TESTNET) as Transaction;
    serverOnly.sign(service.serverKeypair);
    expect(() => service.verifyChallenge(serverOnly.toXDR())).toThrow(Sep10Error);
  });

  it('rejects a challenge signed by an unrelated wallet', () => {
    const service = makeService();
    const client = Keypair.random();
    const attacker = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());
    const signed = signChallengeXdr(challenge.transaction, attacker);

    expect(() => service.verifyChallenge(signed)).toThrow(Sep10Error);
  });

  it('rejects signatures produced on a different Stellar network', () => {
    const service = makeService();
    const client = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());

    const publicNetTx = TransactionBuilder.fromXDR(
      challenge.transaction,
      NETWORK_PASSPHRASES.public
    ) as Transaction;
    publicNetTx.sign(client);

    expect(() => service.verifyChallenge(publicNetTx.toXDR())).toThrow(Sep10Error);
  });

  it('rejects expired challenges (time bounds and stored expiry)', () => {
    let now = Date.now();
    const service = makeService({ challengeTtlSeconds: 60, nowMs: () => now });
    const client = Keypair.random();
    const challenge = service.createChallenge(client.publicKey());
    const signed = signChallengeXdr(challenge.transaction, client);

    // Advance past both the stored expiry and transaction time bounds.
    now += 61_000;
    expect(() => service.verifyChallenge(signed)).toThrow(Sep10Error);
    expect(() => service.verifyChallenge(signed)).toThrow(/expired/i);
  });

  it('rejects challenges for invalid accounts and private keys', () => {
    const service = makeService();
    expect(() => service.createChallenge('not-an-account')).toThrow(Sep10Error);
    expect(() => service.createChallenge(Keypair.random().secret())).toThrow(Sep10Error);
    // Copying errors can truncate a key; 55 chars must be rejected.
    const short = Keypair.random().publicKey().slice(0, -1);
    expect(() => service.createChallenge(short)).toThrow(Sep10Error);
  });

  it('rejects a challenge replayed for a different account', () => {
    const service = makeService();
    const alice = Keypair.random();
    const bob = Keypair.random();
    const aliceChallenge = service.createChallenge(alice.publicKey());
    const signedByBob = signChallengeXdr(aliceChallenge.transaction, bob);
    expect(() => service.verifyChallenge(signedByBob)).toThrow(Sep10Error);
  });

  it('validates and normalizes STELLAR_AUTH_SERVER_SECRET without leaking it', () => {
    const kp = Keypair.random();
    expect(normalizeEnvSecret(`  "${kp.secret()}"  `)).toBe(kp.secret());
    expect(resolveServerKeypair(kp.secret()).publicKey()).toBe(kp.publicKey());

    // Public key mistakenly configured as secret must fail with a helpful,
    // non-secret-echoing message.
    try {
      resolveServerKeypair(kp.publicKey(), false);
      throw new Error('expected failure');
    } catch (err) {
      expect((err as Error).message).toContain('STELLAR_AUTH_SERVER_SECRET');
      expect((err as Error).message).not.toContain(kp.publicKey());
    }

    // Production requires an explicit valid secret.
    expect(() => resolveServerKeypair(undefined, true)).toThrow(/STELLAR_AUTH_SERVER_SECRET/);
    // Development falls back to a deterministic dev keypair.
    const devA = resolveServerKeypair(undefined, false);
    const devB = resolveServerKeypair(undefined, false);
    expect(devA.publicKey()).toBe(devB.publicKey());
  });

  it('issues wallet sessions bound to the verified Stellar address', () => {
    const auth = new AuthService();
    const kp = Keypair.random();
    const session = auth.issueWalletSession(kp.publicKey());
    expect(session.user.id).toBe(kp.publicKey());
    expect(session.user.walletAddress).toBe(kp.publicKey());
    expect(session.user.authMode).toBe('wallet');
    expect(session.token).not.toContain(kp.publicKey());
    expect(session.csrfToken).not.toBe(kp.publicKey());
    expect(auth.getSession(session.token)?.id).toBe(kp.publicKey());
    expect(auth.invalidateSession(session.token)).toBe(true);
    expect(auth.getSession(session.token)).toBeNull();
    expect(() => auth.issueWalletSession('not-a-wallet')).toThrow();
  });
});
