export interface AppEnv {
  nodeEnv: string;
  port: number;
  webOrigin: string;
  databaseUrl?: string;
  aiProvider: 'demo' | 'openai_compatible';
  aiModel: string;
  aiApiKey?: string;
  aiTimeoutMs: number;
  aiMaxTokens: number;
  verificationWorkdir?: string;
  verificationTimeoutMs: number;
}

export function loadEnv(): AppEnv {
  const providerRaw = process.env.AI_PROVIDER === 'openai_compatible' ? 'openai_compatible' : 'demo';
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 4000),
    webOrigin: process.env.WEB_ORIGIN || 'http://localhost:5173',
    databaseUrl: process.env.DATABASE_URL || undefined,
    aiProvider: providerRaw,
    aiModel: process.env.AI_MODEL || 'gpt-4o-mini',
    aiApiKey: process.env.AI_PROVIDER_API_KEY || undefined,
    aiTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 30_000),
    aiMaxTokens: Number(process.env.AI_MAX_TOKENS || 2048),
    verificationWorkdir: process.env.VERIFICATION_WORKDIR || undefined,
    verificationTimeoutMs: Number(process.env.VERIFICATION_TIMEOUT_MS || 45_000),
  };
}
