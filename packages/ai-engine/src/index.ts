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
  assumptions: z.array(z.string()).default([]),
});

function buildDemoClarification(context: Record<string, unknown>): z.infer<typeof ClarificationOutputSchema> {
  const projectType = (context.type as ProjectType) || 'soroban_contract';
  const description = String(context.description || '').toLowerCase();
  const objective = String(context.mainObjective || '').toLowerCase();
  const text = `${description} ${objective}`;
  const answers = (context.answers as Record<string, string>) || {};
  const answeredIds = new Set(Object.keys(answers));

  // Infer what the description already covers so we never re-ask it.
  const mentionsAuth = /auth|role|admin|arbiter|buyer|seller|permission|signer/.test(text);
  const mentionsAsset = /token|asset|xlm|sac|amount|payment|fund/.test(text);
  const mentionsDeadline = /timeout|deadline|expiry|expire|ledger|timestamp/.test(text);
  const mentionsWallet = /wallet|freighter|signer|connect/.test(text);
  const mentionsNetwork = /testnet|futurenet|network|rpc|horizon/.test(text);

  const assumptions: string[] = [];
  const questions: ClarificationQuestion[] = [];

  if (projectType === 'soroban_contract') {
    if (!mentionsAuth && !answeredIds.has('q_auth')) {
      questions.push({
        id: 'q_auth',
        question: 'Which Stellar accounts should require explicit `require_auth()` authorization for state-mutating calls?',
        field: 'permissions',
        required: true,
        options: [
          'Depositor & Arbiter roles (recommended)',
          'Admin-only governance',
          'Multi-party (Buyer, Seller, Arbiter)',
        ],
        resolved: false,
      });
    } else {
      assumptions.push('Authorization model inferred from the project description.');
    }

    if (!mentionsAsset && !answeredIds.has('q_asset')) {
      questions.push({
        id: 'q_asset',
        question: 'Will this contract handle native XLM / SAC tokens via `soroban_sdk::token::Client`?',
        field: 'dependencies',
        required: true,
        options: ['Yes, Stellar Asset Contract (SAC) (recommended)', 'No, state tracking only'],
        resolved: false,
      });
    } else {
      assumptions.push('Asset handling inferred from the project description.');
    }

    if (!mentionsDeadline && !answeredIds.has('q_timeout')) {
      questions.push({
        id: 'q_timeout',
        question: 'Should funds or state transitions support a ledger timestamp deadline for refunds or expiry?',
        field: 'constraints',
        required: false,
        options: ['Yes, ledger timestamp deadline (recommended)', 'No deadline needed'],
        resolved: false,
      });
    }

    // Apply any provided answers to mark resolved.
    for (const q of questions) {
      const ans = answers[q.id];
      if (ans) {
        q.answer = ans;
        q.resolved = true;
      }
    }

    // Remove already-resolved questions.
    const unresolved = questions.filter((q) => !q.resolved);
    // Cap at 3.
    const capped = unresolved.slice(0, 3);

    // Skip clarification entirely when nothing material is missing.
    if (capped.length === 0) {
      return {
        questions: [],
        reasoning:
          '[Demo AI] Sufficient requirements inferred from the description; no clarification needed.',
        assumptions,
      };
    }

    return {
      questions: capped,
      reasoning: `[Demo AI] Analyzed Soroban contract description. Asked ${capped.length} essential question(s); inferred the rest as assumptions.`,
      assumptions,
    };
  }

  // stellar plugin
  if (!mentionsWallet && !answeredIds.has('q_wallet')) {
    questions.push({
      id: 'q_wallet',
      question: 'Which signing / wallet transport should the TypeScript plugin target?',
      field: 'dependencies',
      required: true,
      options: ['Freighter browser extension (recommended)', 'Generic Signer interface (BYO signer)', 'Read-only (no signing)'],
      resolved: false,
    });
  } else {
    assumptions.push('Wallet/signer transport inferred from the project description.');
  }

  if (!mentionsNetwork && !answeredIds.has('q_network')) {
    questions.push({
      id: 'q_network',
      question: 'Should the plugin default to Stellar Testnet with configurable RPC/Horizon endpoints?',
      field: 'targetNetwork',
      required: true,
      options: ['Testnet default + configurable (recommended)', 'Futurenet default + configurable'],
      resolved: false,
    });
  } else {
    assumptions.push('Network endpoints inferred from the project description.');
  }

  for (const q of questions) {
    const ans = answers[q.id];
    if (ans) {
      q.answer = ans;
      q.resolved = true;
    }
  }
  const unresolved = questions.filter((q) => !q.resolved).slice(0, 3);
  if (unresolved.length === 0) {
    return {
      questions: [],
      reasoning: '[Demo AI] Sufficient requirements inferred from the description; no clarification needed.',
      assumptions,
    };
  }
  return {
    questions: unresolved,
    reasoning: `[Demo AI] Analyzed Stellar plugin requirements. Asked ${unresolved.length} essential question(s); inferred the rest as assumptions.`,
    assumptions,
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
      const effectiveBaseUrl = this.config.baseUrl || 'https://api.openai.com/v1';
      const endpoint = `${effectiveBaseUrl.replace(/\/$/, '')}/chat/completions`;

      const payload: Record<string, unknown> = {
        model: this.config.model,
        max_tokens: this.config.maxTokens,
        messages: [
          { role: 'system', content: `${request.systemPrompt}\nReturn valid JSON only.` },
          { role: 'user', content: request.userPrompt },
        ],
      };

      // Gemini's OpenAI-compatible endpoint does not support response_format;
      // rely on the system prompt to request valid JSON output instead.
      // For other OpenAI-compatible providers, include response_format if needed.
      if (!/(^|[./])gemini/i.test(String(this.config.model))) {
        payload.response_format = { type: 'json_object' };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorBody = await res.text();
        throw new Error(`AI provider HTTP ${res.status}: ${errorBody}`);
      }

      const payloadRes = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payloadRes.choices?.[0]?.message?.content;
      if (!text) {
        throw new Error('Empty response from AI provider');
      }

      let json: unknown;
      try {
        const trimmed = text.trim();
        const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const candidate = fenced ? fenced[1].trim() : trimmed;
        json = JSON.parse(candidate);
      } catch {
        throw new Error('Invalid JSON response from AI provider');
      }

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

  async clarifyRequirements(
    input: CreateProjectInput,
    answers: Record<string, string> = {},
    existingQuestions: ClarificationQuestion[] = []
  ) {
    const resolvedIds = new Set([
      ...Object.keys(answers),
      ...existingQuestions.filter((q) => q.resolved).map((q) => q.id),
    ]);
    return this.provider.completeStructured({
      workflow: 'clarify',
      systemPrompt:
        'You are a Stellar & Soroban architect. Analyze the project description and identify only essential missing requirements. ' +
        'Policy: ask at most 3 questions; never repeat or re-ask already answered questions; ' +
        'infer non-critical details and list them as assumptions; never silently guess security-critical requirements. ' +
        'Respond with a JSON object with keys: ' +
        '"questions" (array of objects with keys id:string, question:string, field:string, required:boolean, options:string[], resolved:boolean), ' +
        '"reasoning" (string), and "assumptions" (string[]).',
      userPrompt: `Project: ${input.name} (${input.type})\nDescription: ${input.description}\nObjective: ${input.mainObjective}\n` +
        `Already answered: ${JSON.stringify(answers)}\n` +
        `Do not re-ask these question ids: ${JSON.stringify([...resolvedIds])}.`,
      schema: ClarificationOutputSchema,
      context: { ...input, answers, existingQuestions },
    });
  }

  async generateSpecification(input: CreateProjectInput, answers: Record<string, string> = {}) {
    const result = await this.provider.completeStructured({
      workflow: 'specification',
      systemPrompt:
        'Generate a structured ProjectSpecification JSON. Respond with a JSON object with keys: ' +
        'schemaVersion:"1.0.0", projectType:"soroban_contract"|"stellar_plugin", projectName:string, description:string, ' +
        'pattern:"escrow"|"basic_token"|"access_control"|"simple_payments"|"milestone_payments"|"wallet_integration"|"account_info"|"transaction_prep"|"transaction_history"|"payment_monitoring"|"horizon_api"|"soroban_rpc", ' +
        'targetNetwork:"testnet"|"futurenet"|"local", objectives:string[], functionalRequirements:string[], nonFunctionalRequirements:string[], ' +
        'inputs:[{name,type,description}], outputs:[{name,type,description}], permissions:string[], dependencies:string[], ' +
        'securityRequirements:string[], constraints:string[], assumptions:string[], ' +
        'unresolvedQuestions:[{id,question,field,required,options,resolved}], approved:false.',
      userPrompt: `Project: ${input.name}\nType: ${input.type}\nDescription: ${input.description}${Object.keys(answers).length ? `\nAnswers: ${JSON.stringify(answers)}` : ''}`,
      schema: ProjectSpecificationSchema,
      context: { input, answers },
    });
    // A generated specification always requires explicit human approval.
    result.data.approved = false;
    result.data.approvedAt = undefined;
    return result;
  }

  async generateArchitecture(specification: ProjectSpecification) {
    const result = await this.provider.completeStructured({
      workflow: 'architecture',
      systemPrompt:
        'Design a clean, modular Stellar/Soroban architecture. The pattern field MUST exactly equal the specification pattern. ' +
        'Respond with a JSON object with keys: ' +
        'summary:string, pattern:string, modules:[{name,path,responsibility,exports:string[]}], ' +
        'storageLayout:[{key,type,scope:"instance"|"persistent"|"temporary",description}], ' +
        'entryPoints:[{name,params:string[],returns:string,authRequired:boolean,description}], ' +
        'securityControls:string[], assumptions:string[].',
      userPrompt: `Spec for ${specification.projectName} (pattern: ${specification.pattern})\n${JSON.stringify(specification)}`,
      schema: ArchitecturePlanSchema,
      context: { specification },
    });
    // Enforce pattern consistency with the approved specification.
    result.data.pattern = specification.pattern;
    return result;
  }

  async explainCode(filePath: string, content: string, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'explain_code',
      systemPrompt:
        'Explain the generated Stellar/Soroban code accurately. Respond with a JSON object with keys: ' +
        'summary:string, keyComponents:[{name,purpose}], stellarNotes:string[].',
      userPrompt: `Explain ${filePath}:\n${content.slice(0, 4000)}`,
      schema: CodeExplanationSchema,
      context: { filePath, content, projectType },
    });
  }

  async reviewCode(files: Array<{ path: string; content: string }>, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'review_code',
      systemPrompt:
        'Review the generated code for correctness, idioms, and edge cases. Respond with a JSON object with keys: ' +
        'summary:string, strengths:string[], findings:[{severity:"info"|"warning"|"high", title, recommendation}].',
      userPrompt: `Review ${files.length} files for ${projectType}\n${JSON.stringify(files).slice(0, 4000)}`,
      schema: CodeReviewSchema,
      context: { files, projectType },
    });
  }

  async analyzeSecurity(files: Array<{ path: string; content: string }>, projectType: ProjectType) {
    return this.provider.completeStructured({
      workflow: 'security_analysis',
      systemPrompt:
        'Identify potential security risks in the generated code. Respond with a JSON object with keys: ' +
        'summary:string, isAudit:false, findings:[{severity:"low"|"medium"|"high", category, description, mitigation}], recommendations:string[].',
      userPrompt: `Analyze ${files.length} files for ${projectType}\n${JSON.stringify(files).slice(0, 4000)}`,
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
