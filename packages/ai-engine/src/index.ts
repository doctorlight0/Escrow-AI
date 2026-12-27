import { z } from 'zod';
import {
  ArchitecturePlanSchema,
  ClarificationQuestionSchema,
  ProjectSpecificationSchema,
  inferPatternFromInput,
  type ArchitecturePlan,
  type ClarificationQuestion,
  type CreateProjectInput,
  type ProjectSpecification,
  type ProjectType,
} from '@escrow-ai/project-spec';

export type AIWorkflowType =
  | 'clarify'
  | 'specification'
  | 'architecture'
  | 'generate_contract'
  | 'generate_plugin'
  | 'explain_code'
  | 'review_code'
  | 'security_analysis';

export interface AIProviderConfig {
  provider: 'demo' | 'openai_compatible';
  model: string;
  apiKey?: string;
  baseUrl?: string;
  timeoutMs: number;
  maxTokens: number;
}

export interface AIRequest<T> {
  workflow: AIWorkflowType;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  context?: Record<string, unknown>;
}

export interface AIResponse<T> {
  workflow: AIWorkflowType;
  data: T;
  provider: string;
  model: string;
  isDemo: boolean;
  latencyMs: number;
  warnings: string[];
}

export interface AIProvider {
  readonly id: string;
  readonly name: string;
  readonly isDemo: boolean;
  completeStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>>;
}

export const CodeExplanationSchema = z.object({
  summary: z.string(),
  keyComponents: z.array(
    z.object({
      name: z.string(),
      purpose: z.string(),
    })
  ),
  stellarNotes: z.array(z.string()),
});
export type CodeExplanation = z.infer<typeof CodeExplanationSchema>;

export const CodeReviewSchema = z.object({
  summary: z.string(),
  strengths: z.array(z.string()),
  findings: z.array(
    z.object({
      severity: z.enum(['info', 'warning', 'high']),
      title: z.string(),
      recommendation: z.string(),
    })
  ),
});
export type CodeReview = z.infer<typeof CodeReviewSchema>;

export const SecurityAnalysisSchema = z.object({
  summary: z.string(),
  isAudit: z.literal(false).default(false),
  findings: z.array(
    z.object({
      severity: z.enum(['low', 'medium', 'high']),
      category: z.string(),
      description: z.string(),
      mitigation: z.string(),
    })
  ),
  recommendations: z.array(z.string()),
});
export type SecurityAnalysis = z.infer<typeof SecurityAnalysisSchema>;

export const ClarificationOutputSchema = z.object({
  questions: z.array(ClarificationQuestionSchema),
  reasoning: z.string(),
});

function buildDemoClarification(context: Record<string, unknown>): z.infer<typeof ClarificationOutputSchema> {
  const projectType = (context.type as ProjectType) || 'soroban_contract';
  const description = String(context.description || '').toLowerCase();

  if (projectType === 'soroban_contract') {
    const questions: ClarificationQuestion[] = [
      {
        id: 'q_auth',
        question: 'Which Stellar accounts should require explicit `require_auth()` authorization for state-mutating calls?',
        field: 'permissions',
        required: true,
        options: [
          'Depositor & Arbiter roles',
          'Admin-only governance',
          'Multi-party (Buyer, Seller, Arbiter)',
        ],
        resolved: false,
      },
      {
        id: 'q_asset',
        question: 'Will this contract handle native XLM / SAC tokens via `soroban_sdk::token::Client`?',
        field: 'dependencies',
        required: true,
        options: ['Yes, Stellar Asset Contract (SAC)', 'No, state tracking only'],
        resolved: false,
      },
    ];
    if (!description.includes('timeout') && !description.includes('deadline') && !description.includes('ledger')) {
      questions.push({
        id: 'q_timeout',
        question: 'Should funds or state transitions support a ledger timestamp deadline for refunds or expiry?',
        field: 'constraints',
        required: false,
        options: ['Yes, ledger timestamp deadline', 'No deadline needed'],
        resolved: false,
      });
    }
    return {
      questions,
      reasoning:
        '[Demo AI] Analyzed Soroban contract description for authorization boundaries, token interface usage, and ledger-time constraints.',
    };
  }

  return {
    questions: [
      {
        id: 'q_wallet',
        question: 'Which signing / wallet transport should the TypeScript plugin target?',
        field: 'dependencies',
        required: true,
        options: ['Freighter browser extension', 'Generic Signer interface (BYO signer)', 'Read-only (no signing)'],
        resolved: false,
      },
      {
        id: 'q_network',
        question: 'Should the plugin default to Stellar Testnet with configurable RPC/Horizon endpoints?',
        field: 'targetNetwork',
        required: true,
        options: ['Testnet default + configurable', 'Futurenet default + configurable'],
        resolved: false,
      },
    ],
    reasoning:
      '[Demo AI] Analyzed Stellar plugin requirements for wallet/signer abstraction and network endpoint configuration.',
  };
}

function buildDemoSpecification(context: Record<string, unknown>): ProjectSpecification {
  const input = context.input as CreateProjectInput;
  const existingAnswers = (context.answers as Record<string, string>) || {};
  const pattern =
    input.pattern || inferPatternFromInput(input.type, `${input.description} ${input.mainObjective}`);

  const isContract = input.type === 'soroban_contract';
  const baseQuestions = buildDemoClarification({
    type: input.type,
    description: input.description,
  }).questions.map((q) => {
    const ans = existingAnswers[q.id];
    return ans ? { ...q, answer: ans, resolved: true } : q;
  });

  return {
    schemaVersion: '1.0.0',
    projectType: input.type,
    projectName: input.name,
    description: input.description,
    pattern,
    targetNetwork: input.targetNetwork || 'testnet',
    objectives: [input.mainObjective, ...input.desiredFunctionality.slice(0, 3)],
    functionalRequirements: input.desiredFunctionality,
    nonFunctionalRequirements:
      input.technicalRequirements.length > 0
        ? input.technicalRequirements
        : isContract
          ? [
              'Deterministic Soroban execution with zero floating-point math',
              'Strict require_auth() checks on all privileged entry points',
              'Unit tests via soroban_sdk::Env::default()',
            ]
          : [
              'Strict TypeScript types with zero any leaks',
              'Configurable Stellar network & Horizon/RPC endpoints',
              'Unit tests with Vitest',
            ],
    inputs: isContract
      ? [
          { name: 'env', type: 'soroban_sdk::Env', description: 'Soroban host environment' },
          { name: 'caller', type: 'Address', description: 'Authenticated Stellar account or contract' },
          { name: 'amount', type: 'i128', description: 'Stroop-denominated asset amount (> 0)' },
        ]
      : [
          { name: 'network', type: 'StellarNetwork', description: 'Target Stellar network (testnet/futurenet/local)' },
          { name: 'accountId', type: 'string', description: 'G... Stellar public key validated via StrKey' },
        ],
    outputs: isContract
      ? [
          { name: 'state', type: 'ContractState', description: 'Persisted instance/persistent storage record' },
          { name: 'event', type: 'Symbol', description: 'Emitted Soroban contract event' },
        ]
      : [
          { name: 'result', type: 'PluginResult<T>', description: 'Typed response with network metadata' },
        ],
    permissions: isContract
      ? [
          existingAnswers.q_auth || 'Caller must authorize state transitions via require_auth()',
          'Admin/Arbiter role required for dispute or governance actions',
        ]
      : ['Read-only Horizon/RPC queries or explicit user-approved signing callback'],
    dependencies: isContract
      ? ['soroban-sdk = "22.0.0"']
      : ['@stellar/stellar-sdk'],
    securityRequirements: isContract
      ? [
          'Validate all amounts > 0 and prevent integer overflow with checked arithmetic',
          'Enforce single-initialization guard',
          'Require explicit require_auth() before mutating balances or state',
        ]
      : [
          'Never store or log secret seeds (S...)',
          'Validate all Stellar addresses using StrKey before network calls',
          'Enforce request timeouts on Horizon/RPC calls',
        ],
    constraints:
      input.constraints.length > 0
        ? input.constraints
        : ['Target Testnet/Futurenet only; mainnet deployment requires manual human review'],
    assumptions: [
      `Generated using bounded ${pattern} template in Demo AI mode`,
      'External security audit has not been performed',
    ],
    unresolvedQuestions: baseQuestions,
    approved: false,
  };
}

function buildDemoArchitecture(context: Record<string, unknown>): ArchitecturePlan {
  const spec = context.specification as ProjectSpecification;
  const isContract = spec.projectType === 'soroban_contract';

  if (isContract) {
    return {
      summary: `[Demo AI] Bounded Soroban smart contract architecture for "${spec.projectName}" using the "${spec.pattern}" pattern.`,
      pattern: spec.pattern,
      modules: [
        {
          name: 'Contract Crate',
          path: 'src/lib.rs',
          responsibility: 'Soroban contract entry points, storage keys, error enum, and event emission',
          exports: ['Contract', 'ContractError', 'ContractState'],
        },
        {
          name: 'Unit Tests',
          path: 'src/test.rs',
          responsibility: 'Deterministic Soroban Env::default() tests covering happy paths and auth/amount failures',
          exports: ['test_happy_path', 'test_unauthorized_rejected'],
        },
        {
          name: 'Cargo Manifest',
          path: 'Cargo.toml',
          responsibility: 'Pinned soroban-sdk dependency and release profile optimized for WASM',
          exports: [],
        },
      ],
      storageLayout: [
        {
          key: 'DataKey::Initialized',
          type: 'bool',
          scope: 'instance',
          description: 'Prevents re-initialization attacks',
        },
        {
          key: 'DataKey::Config',
          type: 'ContractConfig',
          scope: 'instance',
          description: 'Stores authorized addresses, token address, and state',
        },
      ],
      entryPoints: [
        {
          name: 'initialize',
          params: ['env: Env', 'admin: Address'],
          returns: 'Result<(), ContractError>',
          authRequired: true,
          description: 'One-time contract initialization with admin authorization',
        },
        {
          name: 'execute',
          params: ['env: Env', 'caller: Address', 'amount: i128'],
          returns: 'Result<(), ContractError>',
          authRequired: true,
          description: 'Primary state-transition entry point for the selected pattern',
        },
        {
          name: 'get_state',
          params: ['env: Env'],
          returns: 'ContractConfig',
          authRequired: false,
          description: 'Read-only inspection of current contract configuration and status',
        },
      ],
      securityControls: spec.securityRequirements,
      assumptions: spec.assumptions,
    };
  }

  return {
    summary: `[Demo AI] Modular TypeScript Stellar plugin architecture for "${spec.projectName}" using the "${spec.pattern}" pattern.`,
    pattern: spec.pattern,
    modules: [
      {
        name: 'Plugin Client',
        path: 'src/index.ts',
        responsibility: 'Typed Stellar integration client, StrKey validation, and network configuration',
        exports: ['createStellarPlugin', 'StellarPluginConfig', 'PluginResult'],
      },
      {
        name: 'Unit Tests',
        path: 'src/index.test.ts',
        responsibility: 'Vitest unit tests for address validation, config defaults, and error handling',
        exports: [],
      },
      {
        name: 'Package Manifest',
        path: 'package.json',
        responsibility: 'TypeScript build, typecheck, and test scripts with @stellar/stellar-sdk',
        exports: [],
      },
    ],
    entryPoints: [
      {
        name: 'createStellarPlugin',
        params: ['config: StellarPluginConfig'],
        returns: 'StellarPlugin',
        authRequired: false,
        description: 'Factory returning typed Stellar integration methods',
      },
      {
        name: 'execute',
        params: ['input: PluginInput'],
        returns: 'Promise<PluginResult>',
        authRequired: false,
        description: 'Validates inputs and executes the configured Stellar Horizon/RPC operation',
      },
    ],
    securityControls: spec.securityRequirements,
    assumptions: spec.assumptions,
  };
}

export class MockDemoProvider implements AIProvider {
  readonly id = 'demo';
  readonly name = 'EscrowAI Demo Provider (Deterministic)';
  readonly isDemo = true;

  async completeStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>> {
    const start = Date.now();
    const ctx = request.context || {};
    let raw: unknown;

    switch (request.workflow) {
      case 'clarify':
        raw = buildDemoClarification(ctx);
        break;
      case 'specification':
        raw = buildDemoSpecification(ctx);
        break;
      case 'architecture':
        raw = buildDemoArchitecture(ctx);
        break;
      case 'explain_code': {
        const fileName = String(ctx.filePath || 'generated file');
        const projectType = String(ctx.projectType || 'soroban_contract');
        raw = {
          summary: `[Demo AI] Explanation of ${fileName}: implements structured ${projectType === 'soroban_contract' ? 'Soroban Rust contract' : 'TypeScript Stellar plugin'} logic with explicit input validation.`,
          keyComponents: [
            {
              name: fileName,
              purpose:
                projectType === 'soroban_contract'
                  ? 'Defines Soroban contract state, entry points, and authorization checks.'
                  : 'Provides typed Stellar SDK integration with StrKey validation and network config.',
            },
          ],
          stellarNotes: [
            projectType === 'soroban_contract'
              ? 'Uses soroban_sdk::Env and require_auth() to enforce Stellar account authorization.'
              : 'Uses @stellar/stellar-sdk with configurable Testnet/Futurenet endpoints.',
            'Demo mode response: connect a live AI provider in .env for deep line-by-line analysis.',
          ],
        } satisfies CodeExplanation;
        break;
      }
      case 'review_code': {
        const projectType = String(ctx.projectType || 'soroban_contract');
        raw = {
          summary: `[Demo AI] Automated code review for ${projectType} artifacts.`,
          strengths: [
            'Clear separation of concerns and explicit error types',
            'Includes unit test scaffold and documentation',
          ],
          findings: [
            {
              severity: 'info',
              title: 'Demo Mode Review',
              recommendation:
                'Run full verification checks (cargo test / tsc) and configure a live AI provider for semantic code review.',
            },
          ],
        } satisfies CodeReview;
        break;
      }
      case 'security_analysis': {
        raw = {
          summary: '[Demo AI] Static security posture summary. This is NOT a security audit.',
          isAudit: false,
          findings: [
            {
              severity: 'low',
              category: 'Access Control & Input Validation',
              description: 'Verify that all privileged entry points enforce require_auth() and positive amounts.',
              mitigation: 'Review generated tests and run the Verification Engine before any testnet deployment.',
            },
          ],
          recommendations: [
            'Keep private keys and seeds out of source files and environment logs.',
            'Obtain an independent smart contract audit prior to mainnet use.',
          ],
        } satisfies SecurityAnalysis;
        break;
      }
      default:
        throw new Error(`Unsupported workflow in Demo Provider: ${request.workflow}`);
    }

    const parsed = request.schema.parse(raw);
    return {
      workflow: request.workflow,
      data: parsed,
      provider: this.id,
      model: 'escrowai-demo-v1',
      isDemo: true,
      latencyMs: Math.max(1, Date.now() - start),
      warnings: ['Running in Demo AI mode (no paid external AI API configured).'],
    };
  }
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly id = 'openai_compatible';
  readonly name = 'OpenAI-Compatible HTTP Provider';
  readonly isDemo = false;

  constructor(private readonly config: AIProviderConfig) {
    if (!config.apiKey) {
      throw new Error('AI_PROVIDER_API_KEY is required for openai_compatible provider');
    }
  }

  async completeStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>> {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const endpoint = `${(this.config.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.config.model,
          max_tokens: this.config.maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${request.systemPrompt}\nReturn valid JSON only.` },
            { role: 'user', content: request.userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`AI provider HTTP ${res.status}`);
      }

      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content;
      if (!text) {
        throw new Error('Empty response from AI provider');
      }

      const json = JSON.parse(text);
      const parsed = request.schema.parse(json);

      return {
        workflow: request.workflow,
        data: parsed,
        provider: this.id,
        model: this.config.model,
        isDemo: false,
        latencyMs: Date.now() - start,
        warnings: [],
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export class AIEngine {
  constructor(private readonly provider: AIProvider) {}

  getProviderInfo() {
    return {
      id: this.provider.id,
      name: this.provider.name,
      isDemo: this.provider.isDemo,
    };
  }

  async clarifyRequirements(input: CreateProjectInput) {
    return this.provider.completeStructured({
      workflow: 'clarify',
      systemPrompt: 'You are a Stellar & Soroban architect. Identify missing critical requirements.',
      userPrompt: `Project: ${input.name} (${input.type})\nDescription: ${input.description}\nObjective: ${input.mainObjective}`,
      schema: ClarificationOutputSchema,
      context: { ...input },
    });
  }

  async generateSpecification(input: CreateProjectInput, answers: Record<string, string> = {}) {
    return this.provider.completeStructured({
      workflow: 'specification',
      systemPrompt: 'Generate a structured ProjectSpecification JSON.',
      userPrompt: `Project: ${input.name}\nType: ${input.type}\nDescription: ${input.description}`,
      schema: ProjectSpecificationSchema,
      context: { input, answers },
    });
  }

  async generateArchitecture(specification: ProjectSpecification) {
    return this.provider.completeStructured({
      workflow: 'architecture',
      systemPrompt: 'Design a clean, modular Stellar/Soroban architecture.',
      userPrompt: `Spec for ${specification.projectName} (${specification.pattern})`,
      schema: ArchitecturePlanSchema,
      context: { specification },
    });
  }

  async explainCode(filePath: string, content: string, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'explain_code',
      systemPrompt: 'Explain the generated Stellar/Soroban code accurately.',
      userPrompt: `Explain ${filePath}:\n${content.slice(0, 4000)}`,
      schema: CodeExplanationSchema,
      context: { filePath, content, projectType },
    });
  }

  async reviewCode(files: Array<{ path: string; content: string }>, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'review_code',
      systemPrompt: 'Review the generated code for correctness, idioms, and edge cases.',
      userPrompt: `Review ${files.length} files for ${projectType}`,
      schema: CodeReviewSchema,
      context: { files, projectType },
    });
  }

  async analyzeSecurity(files: Array<{ path: string; content: string }>, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'security_analysis',
      systemPrompt: 'Identify potential security risks in the generated code.',
      userPrompt: `Analyze ${files.length} files for ${projectType}`,
      schema: SecurityAnalysisSchema,
      context: { files, projectType },
    });
  }
}

export function createAIEngine(config?: Partial<AIProviderConfig>): AIEngine {
  const providerType = config?.provider || 'demo';
  const apiKey = config?.apiKey;

  if (providerType === 'openai_compatible' && apiKey) {
    return new AIEngine(
      new OpenAICompatibleProvider({
        provider: 'openai_compatible',
        model: config?.model || 'gpt-4o-mini',
        apiKey,
        baseUrl: config?.baseUrl,
        timeoutMs: config?.timeoutMs || 30_000,
        maxTokens: config?.maxTokens || 2048,
      })
    );
  }

  return new AIEngine(new MockDemoProvider());
}
