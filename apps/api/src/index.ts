import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { assertSep10Configured } from './services/sep10Service.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const currentDir = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(currentDir, '../../../.env') });

const env = loadEnv();

// Production mode requires PostgreSQL; do not silently fall back to in-memory storage.
if (env.nodeEnv === 'production' && !env.databaseUrl) {
  console.error(
    '[escrow-ai-api] FATAL: DATABASE_URL is required in production mode. Refusing to start with in-memory storage.'
  );
  process.exit(1);
}

// Validate SEP-10 signing configuration at startup (fail fast on bad/missing
// production secret). Never log the secret value.
try {
  assertSep10Configured();
} catch (err) {
  console.error(
    `[escrow-ai-api] FATAL: ${err instanceof Error ? err.message : 'SEP-10 configuration error'}`
  );
  process.exit(1);
}

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  console.log(
    `[escrow-ai-api] listening on http://0.0.0.0:${env.port} (AI provider: ${env.aiProvider}, DB: ${env.databaseUrl ? 'configured' : 'demo-in-memory'}, Stellar: ${env.stellarNetwork}, Auth: SEP-10 wallet)`
  );
});
