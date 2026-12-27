import { randomUUID } from 'node:crypto';
import {
  type ProjectActivity,
  type ProjectRecord,
  type CreateProjectInput,
  inferPatternFromInput,
} from '@escrow-ai/project-spec';
import { generateSorobanContract } from '@escrow-ai/contract-generator';
import { generateStellarPlugin } from '@escrow-ai/plugin-generator';

class ProjectStore {
  private projects = new Map<string, ProjectRecord>();

  constructor() {
    this.seedDemoProjects();
  }

  private seedDemoProjects() {
    const now = new Date().toISOString();

    const escrowId = 'demo-escrow-contract';
    const escrowSpec = {
      schemaVersion: '1.0.0' as const,
      projectType: 'soroban_contract' as const,
      projectName: 'Stellar Two-Party Escrow',
      description: 'Bounded Soroban escrow contract with depositor, beneficiary, and arbiter release/refund controls.',
      pattern: 'escrow' as const,
      targetNetwork: 'testnet' as const,
      objectives: ['Hold funds in escrow until arbiter approves release or refund'],
      functionalRequirements: [
        'Initialize escrow with depositor, beneficiary, arbiter, and positive amount',
        'Allow arbiter to release funds to beneficiary',
        'Allow arbiter to refund depositor',
      ],
      nonFunctionalRequirements: ['Deterministic Soroban execution', 'Unit tests via Env::default()'],
      inputs: [
        { name: 'depositor', type: 'Address', description: 'Funding account' },
        { name: 'amount', type: 'i128', description: 'Escrow amount in stroops' },
      ],
      outputs: [{ name: 'EscrowState', type: 'struct', description: 'Current escrow state' }],
      permissions: ['Depositor authorizes initialization', 'Arbiter authorizes release/refund'],
      dependencies: ['soroban-sdk = "22.0.0"'],
      securityRequirements: ['Single initialization guard', 'Positive amount validation'],
      constraints: ['Testnet target only'],
      assumptions: ['Demonstration project pre-seeded for workspace exploration'],
      unresolvedQuestions: [],
      approved: true,
      approvedAt: now,
    };
    const escrowGenerated = generateSorobanContract(escrowSpec);

    this.projects.set(escrowId, {
      id: escrowId,
      ownerId: 'demo-developer',
      name: escrowSpec.projectName,
      type: 'soroban_contract',
      description: escrowSpec.description,
      mainObjective: escrowSpec.objectives[0],
      desiredFunctionality: escrowSpec.functionalRequirements,
      technicalRequirements: escrowSpec.nonFunctionalRequirements,
      constraints: escrowSpec.constraints,
      targetNetwork: 'testnet',
      pattern: 'escrow',
      status: 'generated',
      createdAt: now,
      updatedAt: now,
      specification: escrowSpec,
      architecture: {
        summary: 'Bounded Soroban Escrow Contract with instance storage and arbiter authorization.',
        pattern: 'escrow',
        modules: [
          {
            name: 'EscrowContract',
            path: 'src/lib.rs',
            responsibility: 'State transitions and authorization checks',
            exports: ['initialize', 'release', 'refund', 'get_state'],
          },
          {
            name: 'Unit Tests',
            path: 'src/test.rs',
            responsibility: 'Happy path and invalid amount tests',
            exports: [],
          },
        ],
        storageLayout: [
          { key: 'DataKey::State', type: 'EscrowState', scope: 'instance', description: 'Escrow state' },
        ],
        entryPoints: [
          { name: 'initialize', params: ['env', 'depositor', 'beneficiary', 'arbiter', 'amount'], returns: 'Result<()>', authRequired: true, description: 'Initialize escrow' },
          { name: 'release', params: ['env'], returns: 'Result<()>', authRequired: true, description: 'Release to beneficiary' },
          { name: 'refund', params: ['env'], returns: 'Result<()>', authRequired: true, description: 'Refund to depositor' },
        ],
        securityControls: escrowSpec.securityRequirements,
        assumptions: escrowSpec.assumptions,
      },
      files: escrowGenerated.files,
      verification: null,
      verificationHistory: [],
      conversations: [
        {
          id: randomUUID(),
          role: 'assistant',
          content: '[Demo Project] Pre-loaded Soroban Escrow Contract. You can inspect files, edit the specification, or run Verification.',
          timestamp: now,
          workflow: 'system',
          isDemo: true,
        },
      ],
      activities: [
        {
          id: randomUUID(),
          timestamp: now,
          stage: 'demo_seed',
          message: 'Pre-seeded demonstration Soroban escrow project.',
          status: 'info',
        },
      ],
      activeJob: null,
    });

    const pluginId = 'demo-account-plugin';
    const pluginSpec = {
      schemaVersion: '1.0.0' as const,
      projectType: 'stellar_plugin' as const,
      projectName: 'Stellar Account Watcher Plugin',
      description: 'TypeScript Stellar SDK plugin for validating accounts, fetching balances, and querying Soroban RPC ledger state.',
      pattern: 'account_info' as const,
      targetNetwork: 'testnet' as const,
      objectives: ['Provide typed Stellar account and ledger inspection helpers'],
      functionalRequirements: [
        'Validate G... Stellar public keys using StrKey',
        'Load account sequence and balances from Horizon',
        'Query latest ledger sequence from Soroban RPC',
      ],
      nonFunctionalRequirements: ['Strict TypeScript', 'Vitest unit tests'],
      inputs: [{ name: 'accountId', type: 'string', description: 'Stellar public key' }],
      outputs: [{ name: 'PluginResult', type: 'object', description: 'Typed account summary' }],
      permissions: ['Read-only Horizon & Soroban RPC queries'],
      dependencies: ['@stellar/stellar-sdk'],
      securityRequirements: ['Never store or log secret keys'],
      constraints: ['Testnet default'],
      assumptions: ['Demonstration plugin pre-seeded for workspace exploration'],
      unresolvedQuestions: [],
      approved: true,
      approvedAt: now,
    };
    const pluginGenerated = generateStellarPlugin(pluginSpec);

    this.projects.set(pluginId, {
      id: pluginId,
      ownerId: 'demo-developer',
      name: pluginSpec.projectName,
      type: 'stellar_plugin',
      description: pluginSpec.description,
      mainObjective: pluginSpec.objectives[0],
      desiredFunctionality: pluginSpec.functionalRequirements,
      technicalRequirements: pluginSpec.nonFunctionalRequirements,
      constraints: pluginSpec.constraints,
      targetNetwork: 'testnet',
      pattern: 'account_info',
      status: 'generated',
      createdAt: now,
      updatedAt: now,
      specification: pluginSpec,
      architecture: {
        summary: 'Typed TypeScript Stellar integration plugin using @stellar/stellar-sdk.',
        pattern: 'account_info',
        modules: [
          {
            name: 'Plugin Client',
            path: 'src/index.ts',
            responsibility: 'Horizon & Soroban RPC client with StrKey validation',
            exports: ['createStellarPlugin', 'validatePublicKey'],
          },
        ],
        entryPoints: [
          { name: 'createStellarPlugin', params: ['config'], returns: 'StellarPlugin', authRequired: false, description: 'Instantiate plugin client' },
        ],
        securityControls: pluginSpec.securityRequirements,
        assumptions: pluginSpec.assumptions,
      },
      files: pluginGenerated.files,
      verification: null,
      verificationHistory: [],
      conversations: [
        {
          id: randomUUID(),
          role: 'assistant',
          content: '[Demo Project] Pre-loaded Stellar TypeScript Plugin. Run Verification to execute real `tsc` and `vitest` checks.',
          timestamp: now,
          workflow: 'system',
          isDemo: true,
        },
      ],
      activities: [
        {
          id: randomUUID(),
          timestamp: now,
          stage: 'demo_seed',
          message: 'Pre-seeded demonstration Stellar plugin project.',
          status: 'info',
        },
      ],
      activeJob: null,
    });
  }

  list(ownerId?: string): ProjectRecord[] {
    return Array.from(this.projects.values())
      .filter((p) => (ownerId ? p.ownerId === ownerId : true))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  get(id: string): ProjectRecord | undefined {
    return this.projects.get(id);
  }

  create(input: CreateProjectInput, ownerId: string): ProjectRecord {
    const now = new Date().toISOString();
    const id = randomUUID();
    const pattern =
      input.pattern || inferPatternFromInput(input.type, `${input.description} ${input.mainObjective}`);

    const record: ProjectRecord = {
      id,
      ownerId,
      name: input.name,
      type: input.type,
      description: input.description,
      mainObjective: input.mainObjective,
      desiredFunctionality: input.desiredFunctionality,
      technicalRequirements: input.technicalRequirements,
      constraints: input.constraints,
      targetNetwork: input.targetNetwork,
      pattern,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      specification: null,
      architecture: null,
      files: [],
      verification: null,
      verificationHistory: [],
      conversations: [
        {
          id: randomUUID(),
          role: 'system',
          content: `Project "${input.name}" created (${input.type}). Ready to analyze requirements.`,
          timestamp: now,
          isDemo: false,
        },
      ],
      activities: [
        {
          id: randomUUID(),
          timestamp: now,
          stage: 'created',
          message: `Created ${input.type} project "${input.name}".`,
          status: 'info',
        },
      ],
      activeJob: null,
    };

    this.projects.set(id, record);
    return record;
  }

  update(id: string, patch: Partial<ProjectRecord>): ProjectRecord | undefined {
    const existing = this.projects.get(id);
    if (!existing) return undefined;
    const updated: ProjectRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.projects.set(id, updated);
    return updated;
  }

  addActivity(id: string, activity: Omit<ProjectActivity, 'id' | 'timestamp'>) {
    const existing = this.projects.get(id);
    if (!existing) return;
    existing.activities.unshift({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...activity,
    });
    existing.updatedAt = new Date().toISOString();
  }

  delete(id: string): boolean {
    return this.projects.delete(id);
  }
}

export const projectStore = new ProjectStore();
