import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();

// Production mode requires PostgreSQL; do not silently fall back to in-memory storage.
if (env.nodeEnv === 'production' && !env.databaseUrl) {
  console.error(
    '[escrow-ai-api] FATAL: DATABASE_URL is required in production mode. Refusing to start with in-memory storage.'
  );
  process.exit(1);
}

const app = createApp();

app.listen(env.port, () => {
  console.log(
    `[escrow-ai-api] listening on http://localhost:${env.port} (AI provider: ${env.aiProvider}, DB: ${env.databaseUrl ? 'configured' : 'demo-in-memory'})`
  );
});
