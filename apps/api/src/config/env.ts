import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type StellarNetworkName = 'testnet' | 'futurenet' | 'public' | 'local';

export const NETWORK_PASSPHRASES: Record<StellarNetworkName, string> = {
  testnet: 'Test SDF Network ; September 2015',
  futurenet: 'Test SDF Future Network ; October 2022',
  public: 'Public Global Stellar Network ; September 2015',
  local: 'Standalone Network ; February 2017',
};

export interface AppEnv {
  nodeEnv: string;
  port: number;
  webOrigin: string;
  databaseUrl?: string;
  aiProvider: 'demo' | 'openai_compatible';
  aiModel: string;
  aiApiKey?: string;
  aiBaseUrl?: string;
  aiTimeoutMs: number;
  aiMaxTokens: number;
  verificationWorkdir?: string;
  verificationTimeoutMs: number;
  stellarNetwork: StellarNetworkName;
  stellarNetworkPassphrase: string;
  stellarAuthServerSecret?: string;
  sep10HomeDomain: string;
  sep10WebAuthDomain: string;
  sep10ChallengeTtlSeconds: number;
  sessionTtlMs: number;
}

const envConfigDir = path.dirname(fileURLToPath(import.meta.url));
// apps/api/src/config -> apps/api -> apps -> repo root
const apiRoot = path.resolve(envConfigDir, '../..');
const repoRoot = path.resolve(apiRoot, '../..');

/**
 * Minimal, dependency-free .env reader.
 *
 * Loads the repository root `.env` first and then `apps/api/.env`, with the
 * latter taking precedence. Values already present in `process.env` always win,
 * and empty file values never overwrite an inherited key. Secrets are never
 * logged. No files are created or modified.
 */
function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return out;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eq = withoutExport.indexOf('=');
    if (eq <= 0) continue;
    const key = withoutExport.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = withoutExport.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

let envFilesLoaded = false;
function loadEnvFilesOnce(): void {
  if (envFilesLoaded) return;
  envFilesLoaded = true;
  const merged = {
    ...parseEnvFile(path.join(repoRoot, '.env')),
    ...parseEnvFile(path.join(apiRoot, '.env')),
  };
  for (const [key, value] of Object.entries(merged)) {
    const existing = process.env[key];
    if ((existing === undefined || existing === '') && value !== '') {
      process.env[key] = value;
    }
  }
}

function normalizeNetwork(raw: string | undefined): StellarNetworkName {
  switch ((raw || 'testnet').trim().toLowerCase()) {
    case 'public':
    case 'mainnet':
      return 'public';
    case 'futurenet':
      return 'futurenet';
    case 'local':
    case 'standalone':
      return 'local';
    default:
      return 'testnet';
  }
}

/**
 * True when the API runs in a production deployment (Render sets RENDER /
 * RENDER_EXTERNAL_URL even if NODE_ENV is not set explicitly).
 */
export function isProductionRuntime(): boolean {
  return (
    (process.env.NODE_ENV || '').trim().toLowerCase() === 'production' ||
    Boolean(process.env.RENDER) ||
    Boolean(process.env.RENDER_EXTERNAL_URL)
  );
}

function defaultSep10HomeDomain(): string {
  const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
  if (renderUrl) {
    try {
      return new URL(renderUrl).host;
    } catch {
      // Ignore malformed values and fall back to the local development domain.
    }
  }
  return 'localhost:4000';
}

export function loadEnv(): AppEnv {
  loadEnvFilesOnce();
  const providerRaw = process.env.AI_PROVIDER === 'openai_compatible' ? 'openai_compatible' : 'demo';
  const stellarNetwork = normalizeNetwork(process.env.STELLAR_NETWORK);
  const sep10HomeDomain = (process.env.SEP10_HOME_DOMAIN || defaultSep10HomeDomain()).trim();
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 4000),
    webOrigin: process.env.WEB_ORIGIN || 'http://localhost:5173',
    databaseUrl: process.env.DATABASE_URL || undefined,
    aiProvider: providerRaw,
    aiModel: process.env.AI_MODEL || 'gpt-4o-mini',
    aiApiKey: process.env.AI_PROVIDER_API_KEY || undefined,
    aiBaseUrl: process.env.AI_BASE_URL || undefined,
    aiTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 30_000),
    aiMaxTokens: Number(process.env.AI_MAX_TOKENS || 2048),
    verificationWorkdir: process.env.VERIFICATION_WORKDIR || undefined,
    verificationTimeoutMs: Number(process.env.VERIFICATION_TIMEOUT_MS || 45_000),
    stellarNetwork,
    stellarNetworkPassphrase:
      (process.env.STELLAR_NETWORK_PASSPHRASE || '').trim() ||
      NETWORK_PASSPHRASES[stellarNetwork],
    stellarAuthServerSecret: process.env.STELLAR_AUTH_SERVER_SECRET || undefined,
    sep10HomeDomain,
    sep10WebAuthDomain: (process.env.SEP10_WEB_AUTH_DOMAIN || sep10HomeDomain).trim(),
    sep10ChallengeTtlSeconds: Math.max(
      60,
      Number(process.env.SEP10_CHALLENGE_TTL_SECONDS || 300)
    ),
    sessionTtlMs: Math.max(60_000, Number(process.env.SESSION_TTL_MS || 24 * 60 * 60 * 1000)),
  };
}
