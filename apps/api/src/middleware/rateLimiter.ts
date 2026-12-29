import type { NextFunction, Request, Response } from 'express';
import { loadEnv } from '../config/env.js';

interface RateLimitEntry {
  count: number;
  windowStart: number;
  blockedUntil: number;
}

interface RateLimiterOptions {
  maxAttempts: number;
  windowMs: number;
  blockMs: number;
}

/**
 * Simple in-memory rate limiter for wallet authentication attempts
 * (SEP-10 challenge verification).
 *
 * Tracks attempts by IP address. On exceeding maxAttempts within windowMs,
 * further attempts are blocked for blockMs. A successful verification resets
 * the counter.
 *
 * NOTE: This is an in-memory store. In multi-instance production deployments,
 * a shared store (e.g. Redis) should be used instead; otherwise each instance
 * tracks its own counters and the effective limit is maxAttempts * instances.
 */
export class LoginRateLimiter {
  private attempts = new Map<string, RateLimitEntry>();

  constructor(
    private readonly maxAttempts: number,
    private readonly windowMs: number,
    private readonly blockMs: number
  ) {}

  /**
   * Checks whether the request is allowed. Returns null when allowed, or an
   * object with `retryAfterMs` when rate-limited.
   */
  check(ip: string): { retryAfterMs: number } | null {
    const now = Date.now();
    const entry = this.attempts.get(ip);

    if (!entry) {
      return null;
    }

    // If the window has expired, reset the entry.
    if (now > entry.windowStart + this.windowMs) {
      this.attempts.delete(ip);
      return null;
    }

    // If currently blocked, return retry info.
    if (now < entry.blockedUntil) {
      return { retryAfterMs: entry.blockedUntil - now };
    }

    return null;
  }

  /**
   * Records a failed attempt for the given IP. Returns retry info if the
   * limit has been reached, or null when still allowed.
   */
  recordFailure(ip: string): { retryAfterMs: number } | null {
    const now = Date.now();
    let entry = this.attempts.get(ip);

    if (!entry || now > entry.windowStart + this.windowMs) {
      entry = { count: 1, windowStart: now, blockedUntil: 0 };
      this.attempts.set(ip, entry);
      return null;
    }

    entry.count += 1;

    if (entry.count >= this.maxAttempts) {
      entry.blockedUntil = now + this.blockMs;
      return { retryAfterMs: this.blockMs };
    }

    return null;
  }

  /**
   * Resets the counter for the given IP (called on successful login).
   */
  reset(ip: string): void {
    this.attempts.delete(ip);
  }

  /**
   * Clears all entries (useful for testing).
   */
  clear(): void {
    this.attempts.clear();
  }
}

function getClientIp(req: Request): string {
  // Do not trust arbitrary X-Forwarded-For headers unless a trusted proxy is
  // explicitly configured. Use the direct connection address.
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiterFromEnv(): LoginRateLimiter {
  loadEnv();
  const maxAttempts = Number(process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS || 5);
  const windowMs = Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000);
  const blockMs = Number(process.env.LOGIN_RATE_LIMIT_BLOCK_MS || 15 * 60 * 1000);
  return new LoginRateLimiter(maxAttempts, windowMs, blockMs);
}

const loginRateLimiter = createRateLimiterFromEnv();

export function loginRateLimit(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  const limited = loginRateLimiter.check(ip);

  if (limited) {
    res.set('Retry-After', String(Math.ceil(limited.retryAfterMs / 1000)));
    return res.status(429).json({
      ok: false,
      error: 'Too many authentication attempts. Please try again later.',
      retryAfterMs: limited.retryAfterMs,
    });
  }

  // Attach the limiter to the request so the login controller can record
  // failures and reset on success.
  (req as Request & { _loginRateLimiter?: LoginRateLimiter })._loginRateLimiter =
    loginRateLimiter;
  (req as Request & { _clientIp?: string })._clientIp = ip;

  next();
}

export { loginRateLimiter, type RateLimiterOptions };
