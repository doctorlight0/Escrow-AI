import { randomUUID, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  authMode: 'standard' | 'demo';
  createdAt: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  authMode: 'standard' | 'demo';
}

/**
 * System-reserved owner identity for pre-seeded demonstration content.
 * No login session can assume this identity; seeded projects are read-only
 * for all authenticated users and writable by no one.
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
  expiresAt: number;
}

const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Prefix for auto-generated demo session user IDs, ensuring demo identities
// can never collide with or impersonate standard (registered) user IDs.
const DEMO_USER_ID_PREFIX = 'demo-';

function generateDemoUserId(): string {
  return `${DEMO_USER_ID_PREFIX}${randomBytes(6).toString('hex')}`;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = scryptSync(password, salt, 64);
  const hashBuf = Buffer.from(hash, 'hex');
  return derived.length === hashBuf.length && timingSafeEqual(derived, hashBuf);
}

export class AuthService {
  private users = new Map<string, UserRecord>();
  private sessions = new Map<string, SessionEntry>();

  constructor(private readonly sessionTtlMs = DEFAULT_SESSION_TTL_MS) {}

  register(email: string, name: string, password: string): { token: string; user: SessionUser; expiresAt: string } {
    const normalized = email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === normalized) {
        throw new Error('Email already registered');
      }
    }
    const id = randomUUID();
    const record: UserRecord = {
      id,
      email: normalized,
      name: name.trim(),
      passwordHash: hashPassword(password),
      authMode: 'standard',
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, record);
    const user: SessionUser = { id, email: record.email, name: record.name, authMode: 'standard' };
    return this.issueSession(user);
  }

  login(email: string, password: string): { token: string; user: SessionUser; expiresAt: string } {
    const normalized = email.trim().toLowerCase();
    const found = Array.from(this.users.values()).find((u) => u.email === normalized);
    if (!found || !verifyPassword(password, found.passwordHash)) {
      throw new Error('Invalid email or password');
    }
    const user: SessionUser = { id: found.id, email: found.email, name: found.name, authMode: 'standard' };
    return this.issueSession(user);
  }

  createDemoSession(): { token: string; user: SessionUser; expiresAt: string } {
    if (process.env.DEMO_MODE === 'false') {
      throw new Error('Demo mode is disabled');
    }
    const user: SessionUser = {
      id: generateDemoUserId(),
      email: 'demo@escrowai.local',
      name: 'Demo Developer',
      authMode: 'demo',
    };
    return this.issueSession(user, 'demo-');
  }

  private issueSession(user: SessionUser, prefix = '') {
    const token = `${prefix}${randomUUID()}`;
    const expiresAtMs = Date.now() + this.sessionTtlMs;
    this.sessions.set(token, { user, expiresAt: expiresAtMs });
    return { token, user, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  getSession(token?: string): SessionUser | null {
    if (!token) return null;
    const entry = this.sessions.get(token);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return entry.user;
  }

  invalidateSession(token?: string): boolean {
    if (!token) return false;
    return this.sessions.delete(token);
  }
}

export const authService = new AuthService();
