import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { loadEnv } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/apiRoutes.js';

function normalizeOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function createApp() {
  const env = loadEnv();
  const app = express();

  const allowedOrigins = new Set<string>();
  const primaryOrigin = normalizeOrigin(env.webOrigin);
  if (primaryOrigin) allowedOrigins.add(primaryOrigin);
  if (env.nodeEnv !== 'production') {
    allowedOrigins.add('http://localhost:5173');
    allowedOrigins.add('http://127.0.0.1:5173');
  }

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser requests (curl, server-to-server) carry no Origin header.
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin)) return callback(null, true);
        const err = new Error('CORS origin not allowed') as Error & { statusCode?: number };
        err.statusCode = 403;
        return callback(err);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Idempotency-Key'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

  app.use(errorHandler);
  return app;
}
