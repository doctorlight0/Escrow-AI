import { randomBytes } from 'node:crypto';
import { StrKey } from '@stellar/stellar-sdk';

export interface SessionUser {
  /** Account identity: the verified Stellar public key (G...). */
  id: string;
  walletAddress: string;
  name: string;
  authMode: 'wallet';
}

export interface IssuedSession {
  token: string;
  csrfToken: string;
  user: SessionUser;
  expiresAt: string;
}

/**
 * System-reserved owner identity for pre-seeded demonstration content.
 * This string is not an authenticatable wallet identity (wallet ids are
 * validated G... keys), so no session can ever assume it. Seeded projects stay
 * read-only for all authenticated users.
 */
export const SYSTEM_SEED_OWNER_ID = 'demo-developer';

/**
 * Returns true if the given owner id refers to the system-seeded (read-only)
 * demonstration owner. Mutating these projects is disallowed for all sessions.
 */
export function isSystemSeedOwnerId(ownerId: string): boolean {
  return ownerId === SYSTEM_SEED_OWNER_ID;
}

interface SessionEntry {
  user: SessionUser;
  csrfToken: string;
  expiresAt: number;
}

const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export class AuthService {
  private sessions = new Map<string, SessionEntry>();

  constructor(private readonly sessionTtlMs = DEFAULT_SESSION_TTL_MS) {}

  /**
   * Issues a secure server-side session for a wallet address that has already
   * been proven via SEP-10 signature verification.
   */
  issueWalletSession(
    walletAddress: string,
    nowMs: number = Date.now()
  ): IssuedSession {
    if (!StrKey.isValidEd25519PublicKey(walletAddress)) {
      throw new Error('Cannot issue a session for an invalid Stellar account');
    }
    const user: SessionUser = {
      id: walletAddress,
      walletAddress,
      name: shortenAddress(walletAddress),
      authMode: 'wallet',
    };
    const token = randomBytes(32).toString('hex');
    const csrfToken = randomBytes(24).toString('hex');
    const expiresAtMs = nowMs + this.sessionTtlMs;
    this.sessions.set(token, { user, csrfToken, expiresAt: expiresAtMs });
    return { token, csrfToken, user, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  private getLiveEntry(token?: string, nowMs: number = Date.now()): SessionEntry | null {
    if (!token) return null;
    const entry = this.sessions.get(token);
    if (!entry) return null;
    if (nowMs > entry.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return entry;
  }

  getSession(token?: string, nowMs: number = Date.now()): SessionUser | null {
    return this.getLiveEntry(token, nowMs)?.user ?? null;
  }

  /**
   * Returns the CSRF token bound to a live session. Used by /auth/me so the
   * client can restore its in-memory token after a page refresh.
   */
  getSessionCsrfToken(token?: string, nowMs: number = Date.now()): string | null {
    return this.getLiveEntry(token, nowMs)?.csrfToken ?? null;
  }

  invalidateSession(token?: string): boolean {
    if (!token) return false;
    return this.sessions.delete(token);
  }

  /** Testing helper: number of active session tokens. */
  sessionCount(): number {
    return this.sessions.size;
  }
}

export const authService = new AuthService();
