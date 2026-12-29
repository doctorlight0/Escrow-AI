import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      ok: false,
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err instanceof HttpError) {
    return res.status(err.statusCode).json({
      ok: false,
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (
    err instanceof Error &&
    typeof (err as Error & { statusCode?: number }).statusCode === 'number'
  ) {
    return res
      .status((err as Error & { statusCode: number }).statusCode)
      .json({ ok: false, error: err.message });
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  return res.status(500).json({
    ok: false,
    error: message,
  });
}
