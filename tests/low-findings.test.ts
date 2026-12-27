import { describe, expect, it } from 'vitest';
import {
  isDigestPinned,
  resolveImageReference,
} from '../packages/verification/src/index.js';
import {
  generateSorobanContract,
} from '../packages/contract-generator/src/index.js';
import {
  generateStellarPlugin,
} from '../packages/plugin-generator/src/index.js';
import { PostgresProjectRepository } from '../apps/api/src/repositories/projectRepository.js';
import { CreateProjectInputSchema } from '@escrow-ai/project-spec';

const PG_DSN = 'postgresql://acknowlege@/escrowai?host=/var/run/postgresql';

describe('LOW-2: Docker image digest pinning', () => {
  it('recognizes digest-pinned image references', () => {
    expect(isDigestPinned('node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5')).toBe(true);
    expect(isDigestPinned('rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab')).toBe(true);
  });

  it('rejects floating tag references', () => {
    expect(isDigestPinned('node:20-bookworm')).toBe(false);
    expect(isDigestPinned('rust:1.83-slim')).toBe(false);
    expect(isDigestPinned('latest')).toBe(false);
    expect(isDigestPinned('node@sha256:short')).toBe(false);
  });

  it('defaults to digest-pinned images', () => {
    const node = resolveImageReference(undefined, 'node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5', 'VERIFICATION_NODE_IMAGE');
    expect(node.pinned).toBe(true);
    expect(node.image).toContain('@sha256:');

    const rust = resolveImageReference(undefined, 'rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab', 'VERIFICATION_RUST_IMAGE');
    expect(rust.pinned).toBe(true);
    expect(rust.image).toContain('@sha256:');
  });

  it('reports non-pinned configured references as not pinned', () => {
    const node = resolveImageReference('node:20-bookworm', 'node@sha256:deadbeef', 'VERIFICATION_NODE_IMAGE');
    expect(node.pinned).toBe(false);
    expect(node.image).toBe('node:20-bookworm');
  });
});

describe('LOW-4: Generators respect architecture and specification fields', () => {
  const baseSpec = {
    schemaVersion: '1.0.0',
    projectType: 'soroban_contract' as const,
    projectName: 'Arch Test',
    description: 'A contract for architecture testing.',
    pattern: 'escrow' as const,
    targetNetwork: 'testnet' as const,
    objectives: ['Test architecture influence'],
    functionalRequirements: ['Initialize escrow', 'Release funds'],
    nonFunctionalRequirements: ['Deterministic execution'],
    inputs: [{ name: 'depositor', type: 'Address', description: 'Funding account' }],
    outputs: [{ name: 'EscrowState', type: 'struct', description: 'Escrow state' }],
    permissions: ['Depositor authorizes initialization'],
    dependencies: ['soroban-sdk = "22.0.0"'],
    securityRequirements: ['Single initialization guard'],
    constraints: ['Testnet only'],
    assumptions: ['Demo use only'],
    unresolvedQuestions: [],
    approved: true,
  };

  const architecture = {
    summary: 'Bounded escrow with arbiter-controlled release.',
    pattern: 'escrow',
    modules: [
      { name: 'EscrowContract', path: 'src/lib.rs', responsibility: 'State transitions', exports: ['initialize', 'release'] },
    ],
    storageLayout: [],
    entryPoints: [
      { name: 'initialize', params: ['env', 'depositor', 'amount'], returns: 'Result<()>', authRequired: true, description: 'Initialize escrow' },
    ],
    securityControls: ['require_auth on depositor'],
    assumptions: ['Testnet deployment'],
  };

  const pluginArchitecture = {
    summary: 'Typed account information plugin using Horizon.',
    pattern: 'account_info',
    modules: [
      { name: 'PluginClient', path: 'src/index.ts', responsibility: 'Horizon client wrapper', exports: ['getAccountSummary'] },
    ],
    storageLayout: [],
    entryPoints: [
      { name: 'getAccountSummary', params: ['accountId'], returns: 'PluginResult', authRequired: false, description: 'Fetch account summary' },
    ],
    securityControls: ['StrKey validation on all inputs'],
    assumptions: ['Testnet deployment'],
  };

  it('includes architecture information in generated contract README', async () => {
    const withoutArch = generateSorobanContract(baseSpec);
    const withArch = generateSorobanContract(baseSpec, architecture);

    const readmeWithout = withoutArch.files.find((f) => f.path === 'README.md')!.content;
    const readmeWith = withArch.files.find((f) => f.path === 'README.md')!.content;

    // Without architecture, no architecture section.
    expect(readmeWithout).not.toContain('## Architecture');
    // With architecture, architecture section is present.
    expect(readmeWith).toContain('## Architecture');
    expect(readmeWith).toContain('Bounded escrow with arbiter-controlled release.');
    expect(readmeWith).toContain('EscrowContract');
  });

  it('includes specification fields in generated contract README', async () => {
    const result = generateSorobanContract(baseSpec);
    const readme = result.files.find((f) => f.path === 'README.md')!.content;

    expect(readme).toContain('## Functional Requirements');
    expect(readme).toContain('Initialize escrow');
    expect(readme).toContain('## Inputs');
    expect(readme).toContain('depositor');
    expect(readme).toContain('## Outputs');
    expect(readme).toContain('EscrowState');
  });

  it('reports architectureUsed in metadata when architecture is provided', async () => {
    const withoutArch = generateSorobanContract(baseSpec);
    const withArch = generateSorobanContract(baseSpec, architecture);

    expect(withoutArch.metadata.architectureUsed).toBe(false);
    expect(withArch.metadata.architectureUsed).toBe(true);
    expect(withArch.metadata.patternSource).toBe('architecture');
    expect(withoutArch.metadata.patternSource).toBe('specification');
  });

  it('throws when architecture pattern conflicts with specification pattern', async () => {
    const conflictingArch = { ...architecture, pattern: 'basic_token' as const };
    expect(() => generateSorobanContract(baseSpec, conflictingArch)).toThrow(/conflicts/);
  });

  it('includes architecture information in generated plugin README', async () => {
    const pluginSpec = {
      ...baseSpec,
      projectType: 'stellar_plugin' as const,
      pattern: 'account_info' as const,
    };

    const withoutArch = generateStellarPlugin(pluginSpec);
    const withArch = generateStellarPlugin(pluginSpec, pluginArchitecture);

    const readmeWithout = withoutArch.files.find((f) => f.path === 'README.md')!.content;
    const readmeWith = withArch.files.find((f) => f.path === 'README.md')!.content;

    expect(readmeWithout).not.toContain('## Architecture');
    expect(readmeWith).toContain('## Architecture');
    expect(readmeWith).toContain('Typed account information plugin using Horizon.');
  });

  it('reports architectureUsed in plugin metadata', async () => {
    const pluginSpec = {
      ...baseSpec,
      projectType: 'stellar_plugin' as const,
      pattern: 'account_info' as const,
    };

    const withoutArch = generateStellarPlugin(pluginSpec);
    const withArch = generateStellarPlugin(pluginSpec, pluginArchitecture);

    expect(withoutArch.metadata.architectureUsed).toBe(false);
    expect(withArch.metadata.architectureUsed).toBe(true);
  });

  it('produces deterministic output for identical inputs', async () => {
    const a = generateSorobanContract(baseSpec, architecture);
    const b = generateSorobanContract(baseSpec, architecture);

    expect(a.files.length).toBe(b.files.length);
    for (const fa of a.files) {
      const fb = b.files.find((f) => f.path === fa.path);
      expect(fb).toBeDefined();
      expect(fb!.content).toBe(fa.content);
    }
  });

  it('changing specification functional requirements changes generated README', async () => {
    const specA = { ...baseSpec, functionalRequirements: ['Initialize only'] };
    const specB = { ...baseSpec, functionalRequirements: ['Initialize', 'Release', 'Refund'] };

    const resultA = generateSorobanContract(specA);
    const resultB = generateSorobanContract(specB);

    const readmeA = resultA.files.find((f) => f.path === 'README.md')!.content;
    const readmeB = resultB.files.find((f) => f.path === 'README.md')!.content;

    expect(readmeA).toContain('Initialize only');
    expect(readmeA).not.toContain('Refund');
    expect(readmeB).toContain('Refund');
    expect(readmeA).not.toBe(readmeB);
  });
});

describe('LOW-3: Database ownership consolidation', () => {
  it('migration 003 exists and consolidates ownership columns', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const migrationPath = path.join(
      __dirname,
      '..',
      'apps/api/src/db/003_consolidate_ownership.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const content = fs.readFileSync(migrationPath, 'utf8');
    expect(content).toContain('owner_id');
    expect(content).toContain('user_id');
    expect(content).toContain('Canonical');
  });

  it('PostgresProjectRepository init and CRUD with persistence', async () => {
    const repo = new PostgresProjectRepository(PG_DSN);
    await repo.init();
    expect(repo.mode).toBe('postgres');

    const input = CreateProjectInputSchema.parse({
      name: 'PG Repo Test',
      type: 'soroban_contract',
      description: 'A contract for PostgreSQL repository testing.',
      mainObjective: 'Persistence round-trip',
      desiredFunctionality: ['Initialize', 'Release'],
      targetNetwork: 'testnet',
    });

    const created = await repo.create(input, 'pg-owner-low3');
    expect(created.ownerId).toBe('pg-owner-low3');
    expect(created.name).toBe('PG Repo Test');
    expect(created.status).toBe('draft');

    const fetched = await repo.getById(created.id);
    expect(fetched).toBeDefined();
    expect(fetched?.name).toBe('PG Repo Test');
    expect(fetched?.ownerId).toBe('pg-owner-low3');

    const updated = await repo.update(created.id, 'pg-owner-low3', {
      name: 'PG Repo Test Updated',
      status: 'spec_ready',
    });
    expect(updated?.name).toBe('PG Repo Test Updated');
    expect(updated?.status).toBe('spec_ready');
    expect(updated?.ownerId).toBe('pg-owner-low3');

    const list = await repo.listByOwner('pg-owner-low3');
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.some((p) => p.id === created.id)).toBe(true);

    // Cross-owner rejection
    const crossUpdate = await repo.update(created.id, 'pg-other-owner', { name: 'HACKED' });
    expect(crossUpdate).toBeUndefined();
    const crossDelete = await repo.delete(created.id, 'pg-other-owner');
    expect(crossDelete).toBe(false);

    // Only the owner can delete
    const deleted = await repo.delete(created.id, 'pg-owner-low3');
    expect(deleted).toBe(true);
    expect(await repo.getById(created.id)).toBeUndefined();

    await repo.close();
  });
});
