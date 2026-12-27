import {
  type ArchitecturePlan,
  type GeneratedFile,
  type PluginPattern,
  type ProjectSpecification,
  inferPatternFromInput,
} from '@escrow-ai/project-spec';
import { getNetworkConfig, sanitizeNpmPackageName } from '@escrow-ai/stellar-core';

export interface PluginGenerationResult {
  pattern: PluginPattern;
  packageName: string;
  files: GeneratedFile[];
  metadata: {
    specVersion: string;
    sdkPackage: string;
    assumptions: string[];
    architectureUsed: boolean;
    patternSource: 'specification' | 'architecture';
  };
}

function buildPackageJson(packageName: string, description: string): string {
  return JSON.stringify(
    {
      name: packageName,
      version: '0.1.0',
      private: true,
      type: 'module',
      description: description.slice(0, 140),
      main: './dist/index.js',
      types: './dist/index.d.ts',
      scripts: {
        build: 'tsc -p tsconfig.json',
        typecheck: 'tsc -p tsconfig.json --noEmit',
        test: 'vitest run',
      },
      dependencies: {
        '@stellar/stellar-sdk': '^13.3.0',
      },
      devDependencies: {
        typescript: '^5.7.2',
        vitest: '^2.1.8',
      },
    },
    null,
    2
  );
}

function buildTsConfig(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        declaration: true,
        outDir: 'dist',
        rootDir: 'src',
      },
      include: ['src/**/*.ts'],
    },
    null,
    2
  );
}

function buildPatternMethods(pattern: PluginPattern): { imports: string; methods: string; tests: string } {
  switch (pattern) {
    case 'wallet_integration':
      return {
        imports: '',
        methods: `export interface WalletAdapter {
  isConnected(): Promise<boolean>;
  getPublicKey(): Promise<string>;
  signTransaction?(xdr: string, networkPassphrase: string): Promise<string>;
}

export interface WalletPluginClient {
  pattern: 'wallet_integration';
  network: StellarNetworkName;
  networkPassphrase: string;
  connectWallet(adapter: WalletAdapter): Promise<PluginResult<{ publicKey: string }>>;
  getAccountBalanceSummary(publicKey: string): Promise<PluginResult<{ id: string; balancesCount: number }>>;
}`,
        tests: `  it('connects a valid wallet adapter and rejects invalid public key', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const validKey = Keypair.random().publicKey();
    const okRes = await plugin.connectWallet({
      isConnected: async () => true,
      getPublicKey: async () => validKey,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.data?.publicKey).toBe(validKey);

    const badRes = await plugin.connectWallet({
      isConnected: async () => false,
      getPublicKey: async () => validKey,
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.error).toContain('not connected');
  });`,
      };

    case 'account_info':
      return {
        imports: '',
        methods: ``,
        tests: `  it('rejects invalid public key before network call', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const res = await plugin.getAccountSummary('NOT_A_STELLAR_KEY');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Invalid Stellar');
  });`,
      };

    case 'transaction_prep':
      return {
        imports: ', Asset, BASE_FEE, Memo, Operation, TransactionBuilder',
        methods: `export interface PreparePaymentInput {
  sourceAccountId: string;
  destinationId: string;
  amountXlm: string;
  memoText?: string;
  baseFeeStroops?: string;
  timeoutSeconds?: number;
}

export interface PreparedTransaction {
  unsignedXdr: string;
  networkPassphrase: string;
  signingRequired: true;
}`,
        tests: `  it('prepares unsigned payment XDR without signing or broadcasting', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const source = Keypair.random().publicKey();
    const dest = Keypair.random().publicKey();
    const res = await plugin.preparePaymentTransaction(
      { sourceAccountId: source, destinationId: dest, amountXlm: '10.5', memoText: 'escrow' },
      '100'
    );
    expect(res.ok).toBe(true);
    expect(res.data?.signingRequired).toBe(true);
    expect(typeof res.data?.unsignedXdr).toBe('string');
  });

  it('rejects invalid destination key during transaction prep', async () => {
    const plugin = createStellarPlugin({ network: 'testnet' });
    const res = await plugin.preparePaymentTransaction({
      sourceAccountId: Keypair.random().publicKey(),
      destinationId: 'BAD_KEY',
      amountXlm: '5',
    });
    expect(res.ok).toBe(false);
  });`,
      };

    case 'transaction_history':
      return {
        imports: '',
        methods: `export interface HistoryQueryOptions {
  limit?: number;
  cursor?: string;
  order?: 'asc' | 'desc';
}

export interface TransactionSummary {
  id: string;
  hash: string;
  successful: boolean;
  createdAt: string;
  pagingToken: string;
}`,
        tests: `  it('validates accountId before fetching transaction history', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const res = await plugin.getTransactionHistory('INVALID', { limit: 10 });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Invalid Stellar');
  });`,
      };

    case 'payment_monitoring':
      return {
        imports: '',
        methods: `export interface PaymentEventRecord {
  id: string;
  pagingToken: string;
  createdAt: string;
  type: string;
}`,
        tests: `  it('rejects invalid accountId in payment monitoring', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const res = await plugin.fetchRecentPayments('BAD_ACCOUNT');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Invalid Stellar');
  });`,
      };

    case 'horizon_api':
      return {
        imports: '',
        methods: ``,
        tests: `  it('rejects invalid accountId in Horizon account lookup', async () => {
    const plugin = createStellarPlugin({ network: 'testnet', timeoutMs: 2000 });
    const res = await plugin.getAccountRaw('INVALID');
    expect(res.ok).toBe(false);
  });`,
      };

    case 'soroban_rpc':
      return {
        imports: '',
        methods: ``,
        tests: `  it('validates contract ID format before Soroban RPC inspection', () => {
    expect(validateContractId('INVALID_CONTRACT')).toBe(false);
  });`,
      };
  }
}

function buildPatternImplementation(pattern: PluginPattern): string {
  switch (pattern) {
    case 'wallet_integration':
      return `    async connectWallet(adapter: WalletAdapter): Promise<PluginResult<{ publicKey: string }>> {
      try {
        const connected = await withTimeout(adapter.isConnected(), timeoutMs, 'wallet.isConnected');
        if (!connected) {
          return { ok: false, network: config.network, pattern: 'wallet_integration', error: 'Wallet is not connected' };
        }
        const publicKey = await withTimeout(adapter.getPublicKey(), timeoutMs, 'wallet.getPublicKey');
        if (!validatePublicKey(publicKey)) {
          return { ok: false, network: config.network, pattern: 'wallet_integration', error: 'Wallet returned invalid Stellar public key' };
        }
        return { ok: true, network: config.network, pattern: 'wallet_integration', data: { publicKey } };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'wallet_integration', error: err instanceof Error ? err.message : 'Wallet connection failed' };
      }
    },

    async getAccountBalanceSummary(publicKey: string): Promise<PluginResult<{ id: string; balancesCount: number }>> {
      if (!validatePublicKey(publicKey)) {
        return { ok: false, network: config.network, pattern: 'wallet_integration', error: 'Invalid Stellar Ed25519 public key' };
      }
      try {
        const account = await withTimeout(horizon.loadAccount(publicKey.trim()), timeoutMs, 'horizon.loadAccount');
        return {
          ok: true,
          network: config.network,
          pattern: 'wallet_integration',
          data: { id: account.accountId(), balancesCount: account.balances.length },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'wallet_integration', error: err instanceof Error ? err.message : 'Account lookup failed' };
      }
    },`;

    case 'account_info':
      return `    async getAccountSummary(accountId: string): Promise<PluginResult<{ id: string; sequence: string; balancesCount: number }>> {
      if (!validatePublicKey(accountId)) {
        return { ok: false, network: config.network, pattern: 'account_info', error: 'Invalid Stellar Ed25519 public key (expected G...)' };
      }
      try {
        const account = await withTimeout(horizon.loadAccount(accountId.trim()), timeoutMs, 'horizon.loadAccount');
        return {
          ok: true,
          network: config.network,
          pattern: 'account_info',
          data: {
            id: account.accountId(),
            sequence: account.sequenceNumber(),
            balancesCount: account.balances.length,
          },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'account_info', error: err instanceof Error ? err.message : 'Account not found or Horizon error' };
      }
    },`;

    case 'transaction_prep':
      return `    async preparePaymentTransaction(
      input: PreparePaymentInput,
      sequenceOverride?: string
    ): Promise<PluginResult<PreparedTransaction>> {
      if (!validatePublicKey(input.sourceAccountId) || !validatePublicKey(input.destinationId)) {
        return { ok: false, network: config.network, pattern: 'transaction_prep', error: 'Invalid source or destination Stellar public key' };
      }
      if (!/^\\d+(\\.\\d{1,7})?$/.test(input.amountXlm) || Number(input.amountXlm) <= 0) {
        return { ok: false, network: config.network, pattern: 'transaction_prep', error: 'Invalid positive XLM amount' };
      }
      try {
        const account = sequenceOverride
          ? ({ accountId: () => input.sourceAccountId, sequenceNumber: () => sequenceOverride, incrementSequenceNumber: () => {} } as unknown as Awaited<ReturnType<typeof horizon.loadAccount>>)
          : await withTimeout(horizon.loadAccount(input.sourceAccountId.trim()), timeoutMs, 'horizon.loadAccount');

        const builder = new TransactionBuilder(account, {
          fee: input.baseFeeStroops || BASE_FEE,
          networkPassphrase: defaults.passphrase,
        }).addOperation(
          Operation.payment({
            destination: input.destinationId.trim(),
            asset: Asset.native(),
            amount: input.amountXlm,
          })
        );
        if (input.memoText) {
          builder.addMemo(Memo.text(input.memoText.slice(0, 28)));
        }
        const tx = builder.setTimeout(input.timeoutSeconds ?? 30).build();
        return {
          ok: true,
          network: config.network,
          pattern: 'transaction_prep',
          data: {
            unsignedXdr: tx.toXDR(),
            networkPassphrase: defaults.passphrase,
            signingRequired: true,
          },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'transaction_prep', error: err instanceof Error ? err.message : 'Transaction build failed' };
      }
    },`;

    case 'transaction_history':
      return `    async getTransactionHistory(
      accountId: string,
      opts: HistoryQueryOptions = {}
    ): Promise<PluginResult<{ records: TransactionSummary[]; nextCursor?: string }>> {
      if (!validatePublicKey(accountId)) {
        return { ok: false, network: config.network, pattern: 'transaction_history', error: 'Invalid Stellar Ed25519 public key' };
      }
      try {
        let call = horizon.transactions().forAccount(accountId.trim()).limit(Math.min(Math.max(opts.limit ?? 10, 1), 100));
        if (opts.cursor) call = call.cursor(opts.cursor);
        if (opts.order) call = call.order(opts.order);
        const page = await withTimeout(call.call(), timeoutMs, 'horizon.transactions');
        const records: TransactionSummary[] = page.records.map((r) => ({
          id: r.id,
          hash: r.hash,
          successful: r.successful,
          createdAt: r.created_at,
          pagingToken: r.paging_token,
        }));
        return {
          ok: true,
          network: config.network,
          pattern: 'transaction_history',
          data: {
            records,
            nextCursor: records.length > 0 ? records[records.length - 1].pagingToken : undefined,
          },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'transaction_history', error: err instanceof Error ? err.message : 'Failed to fetch history' };
      }
    },`;

    case 'payment_monitoring':
      return `    async fetchRecentPayments(
      accountId: string,
      opts: { cursor?: string; limit?: number } = {}
    ): Promise<PluginResult<{ payments: PaymentEventRecord[]; nextCursor?: string }>> {
      if (!validatePublicKey(accountId)) {
        return { ok: false, network: config.network, pattern: 'payment_monitoring', error: 'Invalid Stellar Ed25519 public key' };
      }
      try {
        let call = horizon.payments().forAccount(accountId.trim()).limit(Math.min(Math.max(opts.limit ?? 10, 1), 100));
        if (opts.cursor) call = call.cursor(opts.cursor);
        const page = await withTimeout(call.call(), timeoutMs, 'horizon.payments');
        const payments: PaymentEventRecord[] = page.records.map((r) => ({
          id: r.id,
          pagingToken: r.paging_token,
          createdAt: r.created_at,
          type: r.type,
        }));
        return {
          ok: true,
          network: config.network,
          pattern: 'payment_monitoring',
          data: {
            payments,
            nextCursor: payments.length > 0 ? payments[payments.length - 1].pagingToken : opts.cursor,
          },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'payment_monitoring', error: err instanceof Error ? err.message : 'Payment query failed' };
      }
    },`;

    case 'horizon_api':
      return `    async getFeeStats(): Promise<PluginResult<{ lastLedger: string; minFee: string }>> {
      try {
        const stats = await withTimeout(horizon.feeStats(), timeoutMs, 'horizon.feeStats');
        return {
          ok: true,
          network: config.network,
          pattern: 'horizon_api',
          data: { lastLedger: stats.last_ledger, minFee: stats.fee_charged.min },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'horizon_api', error: err instanceof Error ? err.message : 'Horizon feeStats failed' };
      }
    },

    async getAccountRaw(accountId: string): Promise<PluginResult<{ id: string; sequence: string }>> {
      if (!validatePublicKey(accountId)) {
        return { ok: false, network: config.network, pattern: 'horizon_api', error: 'Invalid Stellar Ed25519 public key' };
      }
      try {
        const acc = await withTimeout(horizon.loadAccount(accountId.trim()), timeoutMs, 'horizon.loadAccount');
        return { ok: true, network: config.network, pattern: 'horizon_api', data: { id: acc.accountId(), sequence: acc.sequenceNumber() } };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'horizon_api', error: err instanceof Error ? err.message : 'Horizon loadAccount failed' };
      }
    },`;

    case 'soroban_rpc':
      return `    async getHealth(): Promise<PluginResult<{ status: string; latestLedger: number }>> {
      try {
        const health = await withTimeout(sorobanRpc.getHealth(), timeoutMs, 'sorobanRpc.getHealth');
        return {
          ok: true,
          network: config.network,
          pattern: 'soroban_rpc',
          data: { status: health.status, latestLedger: health.latestLedger },
        };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'soroban_rpc', error: err instanceof Error ? err.message : 'Soroban RPC health failed' };
      }
    },

    async getLatestLedger(): Promise<PluginResult<{ sequence: number }>> {
      try {
        const latest = await withTimeout(sorobanRpc.getLatestLedger(), timeoutMs, 'sorobanRpc.getLatestLedger');
        return { ok: true, network: config.network, pattern: 'soroban_rpc', data: { sequence: latest.sequence } };
      } catch (err) {
        return { ok: false, network: config.network, pattern: 'soroban_rpc', error: err instanceof Error ? err.message : 'Soroban RPC ledger failed' };
      }
    },`;
  }
}

function buildPluginSource(spec: ProjectSpecification, pattern: PluginPattern): string {
  const net = getNetworkConfig(spec.targetNetwork);
  const extra = buildPatternMethods(pattern);
  const impl = buildPatternImplementation(pattern);

  return `import { Horizon, Networks, StrKey, rpc${extra.imports} } from '@stellar/stellar-sdk';

export type StellarNetworkName = 'testnet' | 'futurenet' | 'local';

export interface StellarPluginConfig {
  network: StellarNetworkName;
  horizonUrl?: string;
  sorobanRpcUrl?: string;
  timeoutMs?: number;
}

export interface PluginResult<T> {
  ok: boolean;
  network: StellarNetworkName;
  pattern: '${pattern}';
  data?: T;
  error?: string;
}

const DEFAULT_ENDPOINTS: Record<
  StellarNetworkName,
  { horizonUrl: string; sorobanRpcUrl: string; passphrase: string }
> = {
  testnet: {
    horizonUrl: '${net.horizonUrl}',
    sorobanRpcUrl: '${net.sorobanRpcUrl}',
    passphrase: Networks.TESTNET,
  },
  futurenet: {
    horizonUrl: 'https://horizon-futurenet.stellar.org',
    sorobanRpcUrl: 'https://rpc-futurenet.stellar.org',
    passphrase: Networks.FUTURENET,
  },
  local: {
    horizonUrl: 'http://localhost:8000',
    sorobanRpcUrl: 'http://localhost:8000/soroban/rpc',
    passphrase: 'Standalone Network ; February 2017',
  },
};

export function validatePublicKey(address: string): boolean {
  return typeof address === 'string' && StrKey.isValidEd25519PublicKey(address.trim());
}

export function validateContractId(contractId: string): boolean {
  return typeof contractId === 'string' && StrKey.isValidContract(contractId.trim());
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(\`\${label} timed out after \${timeoutMs}ms\`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

${extra.methods}

/**
 * ${spec.projectName} — Stellar TypeScript Plugin (${pattern})
 * Generated by EscrowAI. Never handles or stores private keys.
 */
export function createStellarPlugin(config: StellarPluginConfig = { network: '${spec.targetNetwork}' }) {
  const defaults = DEFAULT_ENDPOINTS[config.network];
  if (!defaults) {
    throw new Error(\`Unsupported Stellar network: \${String(config.network)}\`);
  }
  const timeoutMs = config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : 15_000;
  const horizonUrl = config.horizonUrl || defaults.horizonUrl;
  const sorobanRpcUrl = config.sorobanRpcUrl || defaults.sorobanRpcUrl;

  const horizon = new Horizon.Server(horizonUrl);
  const sorobanRpc = new rpc.Server(sorobanRpcUrl);

  return {
    pattern: '${pattern}' as const,
    network: config.network,
    networkPassphrase: defaults.passphrase,
    horizonUrl,
    sorobanRpcUrl,
    timeoutMs,

${impl}
  };
}
`;
}

function buildPluginTest(spec: ProjectSpecification, pattern: PluginPattern): string {
  const extra = buildPatternMethods(pattern);
  return `import { describe, expect, it } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { createStellarPlugin, validateContractId, validatePublicKey, withTimeout } from './index.js';

describe('${spec.projectName} (${pattern})', () => {
  it('validates Stellar public keys accurately', () => {
    const valid = Keypair.random().publicKey();
    expect(validatePublicKey(valid)).toBe(true);
    expect(validatePublicKey('INVALID_KEY')).toBe(false);
    expect(validatePublicKey('')).toBe(false);
  });

  it('initializes plugin with configured network endpoints and timeout', () => {
    const plugin = createStellarPlugin({ network: '${spec.targetNetwork}', timeoutMs: 5000 });
    expect(plugin.pattern).toBe('${pattern}');
    expect(plugin.network).toBe('${spec.targetNetwork}');
    expect(plugin.timeoutMs).toBe(5000);
    expect(plugin.horizonUrl).toContain('http');
    expect(plugin.sorobanRpcUrl).toContain('http');
  });

  it('enforces timeout via withTimeout helper', async () => {
    const slow = new Promise((resolve) => setTimeout(resolve, 250));
    await expect(withTimeout(slow, 20, 'testOp')).rejects.toThrow(/timed out/);
  });

${extra.tests}
});
`;
}

export function generateStellarPlugin(
  spec: ProjectSpecification,
  architecture?: ArchitecturePlan | null
): PluginGenerationResult {
  if (spec.projectType !== 'stellar_plugin') {
    throw new Error('Plugin generator only accepts stellar_plugin specifications');
  }

  const validPatterns: PluginPattern[] = [
    'wallet_integration',
    'account_info',
    'transaction_prep',
    'transaction_history',
    'payment_monitoring',
    'horizon_api',
    'soroban_rpc',
  ];

  const pattern: PluginPattern = validPatterns.includes(spec.pattern as PluginPattern)
    ? (spec.pattern as PluginPattern)
    : (inferPatternFromInput('stellar_plugin', spec.description) as PluginPattern);

  // Validate consistency between specification and architecture when both are provided.
  if (architecture && architecture.pattern && architecture.pattern !== pattern) {
    throw new Error(
      `Architecture pattern '${architecture.pattern}' conflicts with specification pattern '${pattern}'.`
    );
  }

  const packageName = sanitizeNpmPackageName(spec.projectName);

  const readme = `# ${spec.projectName}

TypeScript Stellar plugin generated by **EscrowAI**.

- **Pattern:** \`${pattern}\`
- **Target Network:** \`${spec.targetNetwork}\`
- **Spec Version:** \`${spec.schemaVersion}\`
- **Timeout:** Enforced via \`StellarPluginConfig.timeoutMs\` (default 15000ms)

${architecture ? `## Architecture

${architecture.summary}

**Modules:**
${architecture.modules.map((m) => `- \`${m.name}\` (${m.path}): ${m.responsibility}`).join('\n')}

**Entry Points:**
${architecture.entryPoints.map((e) => `- \`${e.name}\`: ${e.returns} (auth required: ${e.authRequired})`).join('\n')}

**Security Controls:**
${architecture.securityControls.map((c) => `- ${c}`).join('\n')}

`
: ''
}

## Functional Requirements

${spec.functionalRequirements.map((r) => `- ${r}`).join('\n') || 'None specified.'}

## Inputs

${spec.inputs.map((i) => `- \`${i.name}\` (\`${i.type}\`): ${i.description}`).join('\n') || 'None specified.'}

## Outputs

${spec.outputs.map((o) => `- \`${o.name}\` (\`${o.type}\`): ${o.description}`).join('\n') || 'None specified.'}

## Usage

\`\`\`ts
import { createStellarPlugin } from './src/index.js';

const plugin = createStellarPlugin({ network: '${spec.targetNetwork}', timeoutMs: 10000 });
\`\`\`

## Verification

\`\`\`bash
npm run typecheck
npm test
\`\`\`
`;

  const files: GeneratedFile[] = [
    {
      path: 'package.json',
      language: 'json',
      content: buildPackageJson(packageName, spec.description),
      description: 'NPM package manifest with @stellar/stellar-sdk',
    },
    {
      path: 'tsconfig.json',
      language: 'json',
      content: buildTsConfig(),
      description: 'Strict TypeScript configuration',
    },
    {
      path: 'src/index.ts',
      language: 'typescript',
      content: buildPluginSource(spec, pattern),
      description: `Typed Stellar plugin implementation (${pattern})`,
    },
    {
      path: 'src/index.test.ts',
      language: 'typescript',
      content: buildPluginTest(spec, pattern),
      description: 'Vitest unit tests for validation, timeout, and pattern methods',
    },
    {
      path: 'README.md',
      language: 'markdown',
      content: readme,
      description: 'Plugin usage and verification documentation',
    },
  ];

  return {
    pattern,
    packageName,
    files,
    metadata: {
      specVersion: spec.schemaVersion,
      sdkPackage: '@stellar/stellar-sdk',
      assumptions: spec.assumptions,
      architectureUsed: Boolean(architecture && architecture.modules.length > 0),
      patternSource: architecture && architecture.pattern ? 'architecture' : 'specification',
    },
  };
}
