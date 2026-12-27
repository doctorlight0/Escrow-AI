import { describe, expect, it } from 'vitest';
import { PostgresProjectRepository } from '../apps/api/src/repositories/projectRepository.js';
import { CreateProjectInputSchema } from '@escrow-ai/project-spec';

const PG_DSN = 'postgresql://acknowlege@/escrowai?host=/var/run/postgresql';

const testInput = CreateProjectInputSchema.parse({
  name: 'PG Persistence Test',
  type: 'soroban_contract',
  description: 'A contract to verify PostgreSQL persistence across restarts.',
  mainObjective: 'Verify records survive restarts',
  desiredFunctionality: ['Initialize', 'Release', 'Refund'],
  technicalRequirements: ['Requires Auth', 'Positive Amounts'],
  constraints: ['Testnet only'],
  targetNetwork: 'testnet',
});

describe('PostgreSQL Persistence (survives restarts)', () => {
  it('records created by one repository instance are visible to a fresh instance', async () => {
    const ownerId = 'pg-persistence-owner';

    // "Start 1": create the project and advance it through the pipeline.
    const repo1 = new PostgresProjectRepository(PG_DSN);
    await repo1.init();

    const created = await repo1.create(testInput, ownerId);
    expect(created.id).toBeDefined();

    // Update with a specification and files to exercise JSONB round-trips.
    const spec = {
      schemaVersion: '1.0.0' as const,
      projectType: 'soroban_contract' as const,
      projectName: 'PG Persistence Test',
      description: 'A contract to verify PostgreSQL persistence across restarts.',
      pattern: 'escrow' as const,
      targetNetwork: 'testnet' as const,
      objectives: ['Secure escrow'],
      functionalRequirements: ['Initialize', 'Release', 'Refund'],
      nonFunctionalRequirements: ['Deterministic'],
      inputs: [{ name: 'depositor', type: 'Address', description: 'Funding account' }],
      outputs: [{ name: 'state', type: 'struct', description: 'Escrow state' }],
      permissions: ['Depositor authorizes init'],
      dependencies: ['soroban-sdk = "22.0.0"'],
      securityRequirements: ['Single init guard'],
      constraints: ['Testnet only'],
      assumptions: ['Test'],
      unresolvedQuestions: [],
      approved: true,
      approvedAt: new Date().toISOString(),
    };
    await repo1.update(created.id, ownerId, {
      specification: spec,
      pattern: 'escrow',
      status: 'spec_ready',
    });

    // "Start 2": a brand-new repository instance (new pool/connection).
    const repo2 = new PostgresProjectRepository(PG_DSN);
    await repo2.init();

    const reloaded = await repo2.getById(created.id);
    expect(reloaded).toBeDefined();
    expect(reloaded?.name).toBe('PG Persistence Test');
    expect(reloaded?.ownerId).toBe(ownerId);
    expect(reloaded?.status).toBe('spec_ready');
    expect(reloaded?.pattern).toBe('escrow');

    // Specification round-trip through JSONB.
    expect(reloaded?.specification).not.toBeNull();
    expect(reloaded?.specification?.projectName).toBe('PG Persistence Test');
    expect(reloaded?.specification?.approved).toBe(true);
    expect(reloaded?.specification?.functionalRequirements).toEqual([
      'Initialize',
      'Release',
      'Refund',
    ]);

    // Listing by owner sees the record.
    const list = await repo2.listByOwner(ownerId);
    expect(list.some((p) => p.id === created.id)).toBe(true);

    await repo1.close();
    await repo2.close();
  });

  it('activities and conversations persist across repository instances', async () => {
    const ownerId = 'pg-persistence-activity-owner';

    const repo1 = new PostgresProjectRepository(PG_DSN);
    await repo1.init();

    const created = await repo1.create(testInput, ownerId);
    await repo1.addActivity(created.id, ownerId, {
      stage: 'persist-test',
      message: 'activity survives restart',
      status: 'info',
    });
    await repo1.update(created.id, ownerId, {
      conversations: [
        ...created.conversations,
        {
          id: 'conv-1',
          role: 'assistant',
          content: 'conversation survives restart',
          timestamp: new Date().toISOString(),
          isDemo: false,
        },
      ],
    });

    const repo2 = new PostgresProjectRepository(PG_DSN);
    await repo2.init();

    const reloaded = await repo2.getById(created.id);
    expect(reloaded?.activities.some((a) => a.message === 'activity survives restart')).toBe(true);
    expect(reloaded?.conversations.some((c) => c.content === 'conversation survives restart')).toBe(true);

    await repo1.close();
    await repo2.close();
  });
});
