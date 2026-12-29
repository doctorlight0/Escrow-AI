import { createHash } from 'node:crypto';
import { Keypair, StrKey, WebAuth, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { loadEnv } from '../config/env.js';

export class Sep10Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Sep10Error';
  }
}

export function isProductionEnv(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.RENDER) ||
    Boolean(process.env.RENDER_EXTERNAL_URL)
  );
}

/**
 * Normalizes a secret seed from env/dashboard paste: trims whitespace and
 * strips matching outer quotes. Never echoes the value in errors.
 */
export function normalizeEnvSecret(raw: string | undefined): string | undefined {
  if (raw == null) return undefined;
  let value = raw.trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value.length > 0 ? value : undefined;
}

/**
 * Resolves the SEP-10 server signing keypair.
 *
 * - Uses STELLAR_AUTH_SERVER_SECRET when provided (must be a valid S... seed).
 * - In production (NODE_ENV=production or Render), a valid explicit secret is
 *   required and startup fails fast without one.
 * - In development only, falls back to a deterministic dev signing key derived
 *   from a fixed label so local flows work without writing any secrets to disk.
 */
export function resolveServerKeypair(
  rawSecret: string | undefined,
  production: boolean = isProductionEnv()
): Keypair {
  const normalized = normalizeEnvSecret(rawSecret);
  if (normalized) {
    if (!StrKey.isValidEd25519SecretSeed(normalized)) {
      const hint = normalized.startsWith('G')
        ? ' It looks like a public key; provide a secret seed starting with S.'
        : '';
      throw new Error(
        `STELLAR_AUTH_SERVER_SECRET is invalid: expected a 56-character Stellar secret seed (S...).${hint}`
      );
    }
    return Keypair.fromSecret(normalized);
  }
  if (production) {
    throw new Error(
      'STELLAR_AUTH_SERVER_SECRET is required in production (56-character Stellar secret seed).'
    );
  }
  const seed = createHash('sha256').update('escrowai-local-dev-sep10-signing-key-v1').digest();
  return Keypair.fromRawEd25519Seed(seed);
}

export interface Sep10Config {
  serverKeypair: Keypair;
  homeDomain: string;
  webAuthDomain: string;
  networkPassphrase: string;
  challengeTtlSeconds: number;
  nowMs?: () => number;
}

interface StoredChallenge {
  account: string;
  expiresAtMs: number;
  issuedAtMs: number;
}

const MAX_PENDING_CHALLENGES = 5000;

/**
 * SEP-10 (Stellar Web Authentication) challenge service.
 *
 * Challenges are single-use, short-lived, bound to the requesting wallet
 * account, and verified cryptographically on the configured Stellar network.
 */
export class Sep10Service {
  readonly serverKeypair: Keypair;
  readonly homeDomain: string;
  readonly webAuthDomain: string;
  readonly networkPassphrase: string;
  readonly challengeTtlSeconds: number;
  private readonly nowMs: () => number;
  private readonly challenges = new Map<string, StoredChallenge>();

  constructor(config: Sep10Config) {
    this.serverKeypair = config.serverKeypair;
    this.homeDomain = config.homeDomain;
    this.webAuthDomain = config.webAuthDomain;
    this.networkPassphrase = config.networkPassphrase;
    this.challengeTtlSeconds = config.challengeTtlSeconds;
    this.nowMs = config.nowMs ?? (() => Date.now());
  }

  get serverAccount(): string {
    return this.serverKeypair.publicKey();
  }

  private pruneExpired(nowMs: number): void {
    for (const [nonce, entry] of this.challenges) {
      if (nowMs > entry.expiresAtMs) this.challenges.delete(nonce);
    }
    // Bound memory if an attacker requests many challenges without verifying.
    while (this.challenges.size >= MAX_PENDING_CHALLENGES) {
      const oldest = this.challenges.keys().next().value;
      if (oldest === undefined) break;
      this.challenges.delete(oldest);
    }
  }

  createChallenge(account: string): {
    transaction: string;
    networkPassphrase: string;
    homeDomain: string;
    webAuthDomain: string;
    expiresAt: string;
  } {
    if (!StrKey.isValidEd25519PublicKey(account)) {
      throw new Sep10Error(
        'Invalid Stellar account. Provide a valid 56-character G... public key from your wallet.'
      );
    }

    const transaction = WebAuth.buildChallengeTx(
      this.serverKeypair,
      account,
      this.homeDomain,
      this.challengeTtlSeconds,
      this.networkPassphrase,
      this.webAuthDomain
    );

    const tx = TransactionBuilder.fromXDR(transaction, this.networkPassphrase) as Transaction;
    const first = tx.operations[0];
    if (!first || first.type !== 'manageData' || !first.value) {
      throw new Error('Failed to build SEP-10 challenge transaction');
    }
    const nonce = Buffer.from(first.value as Buffer).toString('base64');
    const nowMs = this.nowMs();
    this.pruneExpired(nowMs);
    this.challenges.set(nonce, {
      account,
      issuedAtMs: nowMs,
      expiresAtMs: nowMs + this.challengeTtlSeconds * 1000,
    });

    return {
      transaction,
      networkPassphrase: this.networkPassphrase,
      homeDomain: this.homeDomain,
      webAuthDomain: this.webAuthDomain,
      expiresAt: new Date(nowMs + this.challengeTtlSeconds * 1000).toISOString(),
    };
  }

  verifyChallenge(signedTransactionXdr: string): { account: string } {
    const nowMs = this.nowMs();
    const nowSec = Math.floor(nowMs / 1000);
    this.pruneExpired(nowMs);

    let parsed: ReturnType<typeof WebAuth.readChallengeTx>;
    try {
      parsed = WebAuth.readChallengeTx(
        signedTransactionXdr,
        this.serverAccount,
        this.networkPassphrase,
        [this.homeDomain],
        this.webAuthDomain
      );
    } catch (err) {
      throw new Sep10Error(this.describeVerificationError(err));
    }

    const tx = parsed.tx;
    if (Number(tx.sequence) !== 0) {
      throw new Sep10Error('Invalid SEP-10 challenge: sequence number must be 0.');
    }
    if (tx.source !== this.serverAccount) {
      throw new Sep10Error('Invalid SEP-10 challenge: unexpected server account.');
    }
    const timeBounds = tx.timeBounds;
    if (!timeBounds) {
      throw new Sep10Error('Invalid SEP-10 challenge: missing time bounds.');
    }
    if (nowSec < Number(timeBounds.minTime) || nowSec >= Number(timeBounds.maxTime)) {
      throw new Sep10Error('Challenge has expired. Request a new challenge and try again.');
    }
    if (tx.operations.length < 2) {
      throw new Sep10Error('Invalid SEP-10 challenge: missing operations.');
    }

    const first = tx.operations[0];
    if (first.type !== 'manageData' || !first.source || !first.value) {
      throw new Sep10Error('Invalid SEP-10 challenge: first operation is malformed.');
    }
    if (!StrKey.isValidEd25519PublicKey(first.source)) {
      throw new Sep10Error('Invalid SEP-10 challenge: unsupported client account.');
    }
    // All subsequent operations must be ManageData signed by the server account.
    for (const op of tx.operations.slice(1)) {
      if (op.type !== 'manageData' || op.source !== this.serverAccount) {
        throw new Sep10Error('Invalid SEP-10 challenge: unrecognized operations.');
      }
    }

    const nonce = Buffer.from(first.value as Buffer).toString('base64');
    const stored = this.challenges.get(nonce);
    if (!stored) {
      throw new Sep10Error('Challenge is unknown, expired, or has already been used.');
    }
    if (stored.account !== first.source) {
      throw new Sep10Error('Challenge was issued for a different wallet account.');
    }
    if (nowMs > stored.expiresAtMs) {
      this.challenges.delete(nonce);
      throw new Sep10Error('Challenge has expired. Request a new challenge and try again.');
    }

    // SEP-10 without a client domain requires exactly two signatures:
    // the server account and the client wallet account.
    if (tx.signatures.length !== 2) {
      throw new Sep10Error(
        'Challenge must be signed by exactly the server and the wallet account.'
      );
    }

    try {
      WebAuth.verifyChallengeTxSigners(
        signedTransactionXdr,
        this.serverAccount,
        this.networkPassphrase,
        [first.source],
        [this.homeDomain],
        this.webAuthDomain
      );
    } catch (err) {
      throw new Sep10Error(this.describeVerificationError(err));
    }

    // Single-use: consume the challenge only after full verification succeeds.
    this.challenges.delete(nonce);
    return { account: first.source };
  }

  private describeVerificationError(err: unknown): string {
    const raw = err instanceof Error ? err.message : '';
    if (/time ?bound|expired/i.test(raw)) {
      return 'Challenge has expired. Request a new challenge and try again.';
    }
    if (/signature|signer|signed/i.test(raw)) {
      return 'Wallet signature verification failed. Confirm your wallet is on the configured Stellar network and signed the exact challenge.';
    }
    return 'Invalid SEP-10 challenge transaction.';
  }

  /** Testing helper. */
  pendingChallengeCount(): number {
    return this.challenges.size;
  }
}

const env = loadEnv();

export const sep10Service = new Sep10Service({
  serverKeypair: resolveServerKeypair(env.stellarAuthServerSecret),
  homeDomain: env.sep10HomeDomain,
  webAuthDomain: env.sep10WebAuthDomain,
  networkPassphrase: env.stellarNetworkPassphrase,
  challengeTtlSeconds: env.sep10ChallengeTtlSeconds,
});

/** Validates SEP-10 configuration at startup; returns the public server account. */
export function assertSep10Configured(): string {
  return sep10Service.serverAccount;
}
