import { describe, expect, it } from 'vitest';
import { InMemoryProjectRepository } from '../apps/api/src/repositories/projectRepository.js';
import { CreateProjectInputSchema } from '@escrow-ai/project-spec';

function makeInput(overrides: Partial<Parameters<typeof CreateProjectInputSchema.parse>[0]> = {}) {
  return CreateProjectInputSchema.parse({
    name: 'Test Project',
    type: 'soroban_contract',
    description: 'A bounded Soroban escrow contract for repository testing.',
    mainObjective: 'Repository ownership testing',
    desiredFunctionality: ['Initialize', 'Release'],
    targetNetwork: 'testnet',
    ...overrides,
  });
}

describe('Project Repository (In-Memory) Ownership Enforcement', () => {
  async function createRepo() {
    const repo = new InMemoryProjectRepository();
    await repo.init();
    return repo;
  }

  it('creates a project owned by the supplied ownerId', async () => {
    const repo = await createRepo();
    const project = await repo.create(makeInput(), 'owner-alice-1');
    expect(project.ownerId).toBe('owner-alice-1');
    expect(project.name).toBe('Test Project');
    expect(project.status).toBe('draft');
  });

  it('lists only projects belonging to the requesting owner', async () => {
    const repo = await createRepo();
    await repo.create(makeInput({ name: 'Alice Contract' }), 'owner-alice-2');
    await repo.create(makeInput({ name: 'Bob Contract' }), 'owner-bob-2');

    const alice = await repo.listByOwner('owner-alice-2');
    const bob = await repo.listByOwner('owner-bob-2');

    expect(alice.map((p) => p.name)).toEqual(['Alice Contract']);
    expect(bob.map((p) => p.name)).toEqual(['Bob Contract']);
  });

  it('returns undefined for a nonexistent project', async () => {
    const repo = await createRepo();
    const missing = await repo.getById('does-not-exist-3');
    expect(missing).toBeUndefined();
  });

  it('lets the owner get and update their own project', async () => {
    const repo = await createRepo();
    const project = await repo.create(makeInput({ name: 'Owned Project' }), 'owner-alice-4');

    const fetched = await repo.getById(project.id);
    expect(fetched?.ownerId).toBe('owner-alice-4');

    const updated = await repo.update(project.id, 'owner-alice-4', {
      name: 'Renamed Project',
      status: 'spec_ready',
    });
    expect(updated?.name).toBe('Renamed Project');
    expect(updated?.status).toBe('spec_ready');
    expect(updated?.ownerId).toBe('owner-alice-4');
  });

  it('rejects cross-user update and delete (ownership enforcement)', async () => {
    const repo = await createRepo();
    const project = await repo.create(makeInput({ name: 'Alice Private' }), 'owner-alice-5');

    // Bob cannot update Alice's project.
    const bobUpdate = await repo.update(project.id, 'owner-bob-5', {
      name: 'Tampered By Bob',
    });
    expect(bobUpdate).toBeUndefined();

    // Bob cannot delete Alice's project.
    const bobDelete = await repo.delete(project.id, 'owner-bob-5');
    expect(bobDelete).toBe(false);

    // Alice's project is still intact.
    const intact = await repo.getById(project.id);
    expect(intact?.name).toBe('Alice Private');
    expect(intact?.ownerId).toBe('owner-alice-5');
  });

  it('lets the owner delete their own project', async () => {
    const repo = await createRepo();
    const project = await repo.create(makeInput({ name: 'To Be Deleted' }), 'owner-alice-6');

    const deleted = await repo.delete(project.id, 'owner-alice-6');
    expect(deleted).toBe(true);
    expect(await repo.getById(project.id)).toBeUndefined();
  });

  it('does not leak other users projects when listing', async () => {
    const repo = await createRepo();
    await repo.create(makeInput({ name: 'Secret' }), 'owner-alice-7');
    await repo.create(makeInput({ name: 'Also Secret' }), 'owner-alice-7');
    await repo.create(makeInput({ name: 'Bob Public' }), 'owner-bob-7');

    expect(await repo.listByOwner('owner-alice-7')).toHaveLength(2);
    expect(await repo.listByOwner('owner-bob-7')).toHaveLength(1);
    expect(await repo.listByOwner('owner-charlie-7')).toHaveLength(0);
  });
});
