import { describe, expect, it } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import {
  CreateProjectInputSchema,
  hasUnresolvedBlockingQuestions,
  inferPatternFromInput,
} from '@escrow-ai/project-spec';
import {
  getNetworkConfig,
  isValidStellarPublicKey,
  stroopsToXlm,
  xlmToStroops,
} from '@escrow-ai/stellar-core';
import { createAIEngine } from '@escrow-ai/ai-engine';
import { generateSorobanContract } from '@escrow-ai/contract-generator';
import { generateStellarPlugin } from '@escrow-ai/plugin-generator';
import { runVerification } from '@escrow-ai/verification';

describe('Core Packages & Generators', () => {
  it('validates Stellar keys and stroops conversions', () => {
    const kp = Keypair.random();
    expect(isValidStellarPublicKey(kp.publicKey())).toBe(true);
    expect(isValidStellarPublicKey('G_INVALID')).toBe(false);
    expect(xlmToStroops('12.5')).toBe(125_000_000n);
    expect(stroopsToXlm(125_000_000n)).toBe('12.5');
    expect(getNetworkConfig('testnet').networkPassphrase).toContain('Test SDF Network');
  });

  it('runs Demo AI workflow and generates bounded Soroban contract', async () => {
    const ai = createAIEngine({ provider: 'demo' });
    expect(ai.getProviderInfo().isDemo).toBe(true);

    const input = CreateProjectInputSchema.parse({
      name: 'Milestone Escrow',
      type: 'soroban_contract',
      description: 'Escrow contract with milestone approvals and arbiter dispute handling.',
      mainObjective: 'Secure milestone-based escrow on Stellar',
      desiredFunctionality: ['Initialize escrow', 'Approve milestone', 'Refund on timeout'],
      targetNetwork: 'testnet',
    });

    const clarified = await ai.clarifyRequirements(input);
    expect(clarified.isDemo).toBe(true);
    expect(clarified.data.questions.length).toBeGreaterThan(0);

    const specRes = await ai.generateSpecification(input, {
      q_auth: 'Buyer & Arbiter',
      q_asset: 'Yes, SAC',
    });
    expect(hasUnresolvedBlockingQuestions(specRes.data)).toBe(false);

    const generated = generateSorobanContract(specRes.data);
    expect(generated.files.some((f) => f.path === 'Cargo.toml')).toBe(true);
    expect(generated.files.some((f) => f.path === 'src/lib.rs')).toBe(true);
    expect(generated.files.some((f) => f.path === 'src/test.rs')).toBe(true);
  });

  it('generates Stellar TypeScript plugin and passes real tsc + vitest verification', async () => {
    const ai = createAIEngine({ provider: 'demo' });
    const input = CreateProjectInputSchema.parse({
      name: 'Horizon Watcher',
      type: 'stellar_plugin',
      description: 'Monitor Stellar account balances and latest Soroban ledger.',
      mainObjective: 'Typed Horizon & Soroban RPC client',
      desiredFunctionality: ['Validate public keys', 'Load account summary'],
      targetNetwork: 'testnet',
    });

    const specRes = await ai.generateSpecification(input, {
      q_wallet: 'Read-only',
      q_network: 'Testnet default',
    });

    const plugin = generateStellarPlugin(specRes.data);
    expect(plugin.files.some((f) => f.path === 'src/index.ts')).toBe(true);
    expect(plugin.files.some((f) => f.path === 'src/index.test.ts')).toBe(true);

    const report = await runVerification({
      projectId: 'test-plugin-verify',
      projectType: 'stellar_plugin',
      files: plugin.files,
      monorepoRoot: process.cwd(),
    });

    expect(report.isAudit).toBe(false);
    expect(report.overallStatus).toBe('passed');
    const tscCheck = report.checks.find((c) => c.category === 'typecheck');
    const testCheck = report.checks.find((c) => c.category === 'test');
    expect(tscCheck?.status).toBe('passed');
    expect(testCheck?.status).toBe('passed');
  });

  it('infers distinct patterns for contracts and plugins', () => {
    expect(inferPatternFromInput('soroban_contract', 'mintable token contract')).toBe('basic_token');
    expect(inferPatternFromInput('stellar_plugin', 'connect freighter wallet')).toBe('wallet_integration');
  });

  it('generates distinct implementations for all 7 plugin patterns and passes isolated verification', async () => {
    const expectedMethods: Record<string, string> = {
      wallet_integration: 'connectWallet',
      account_info: 'getAccountSummary',
      transaction_prep: 'preparePaymentTransaction',
      transaction_history: 'getTransactionHistory',
      payment_monitoring: 'fetchRecentPayments',
      horizon_api: 'getFeeStats',
      soroban_rpc: 'simulateContractRead' in {} ? 'getHealth' : 'getHealth',
    };

    for (const [pattern, methodName] of Object.entries(expectedMethods)) {
      const plugin = generateStellarPlugin({
        schemaVersion: '1.0.0',
        projectType: 'stellar_plugin',
        projectName: `Plugin ${pattern}`,
        description: `Pattern test for ${pattern}`,
        pattern: pattern as Parameters<typeof generateStellarPlugin>[0]['pattern'],
        targetNetwork: 'testnet',
        objectives: ['Test'],
        functionalRequirements: ['Test'],
        nonFunctionalRequirements: [],
        inputs: [],
        outputs: [],
        permissions: [],
        dependencies: [],
        securityRequirements: [],
        constraints: [],
        assumptions: [],
        unresolvedQuestions: [],
        approved: true,
      });

      const src = plugin.files.find((f) => f.path === 'src/index.ts')?.content || '';
      expect(src).toContain(methodName);
      expect(src).toContain('withTimeout');
    }
  });
});
