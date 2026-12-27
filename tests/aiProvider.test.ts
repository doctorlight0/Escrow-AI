import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, afterEach, beforeEach } from 'vitest';
import {
  AIEngine,
  OpenAICompatibleProvider,
  MockDemoProvider,
  type AIProviderConfig,
  type AIRequest,
  type AIWorkflowType,
  ProjectSpecificationSchema,
  ClarificationOutputSchema,
} from '../packages/ai-engine/src/index.js';

interface MockCall {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body: unknown;
}

let server: Server;
let baseUrl: string;
const calls: MockCall[] = [];
let responseOverride: (req: MockCall) => { status: number; body: unknown } | null = null;

function startMock(): Promise<void> {
  return new Promise((resolve) => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
        const call: MockCall = {
          method: req.method ?? 'GET',
          url: req.url ?? '/',
          headers: req.headers as Record<string, string | undefined>,
          body,
        };
        calls.push(call);
        const override = responseOverride?.(call);
        const status = override?.status ?? 200;
        const payload = override?.body ?? {
          id: 'mock-1',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify({ questions: [], reasoning: 'mock reasoning' }) }, finish_reason: 'stop' }],
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        };
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve();
    });
  });
}

function makeClarifyRequest(): AIRequest<typeof ClarificationOutputSchema> {
  return {
    workflow: 'clarify',
    systemPrompt: 'You are a Stellar & Soroban architect.',
    userPrompt: 'Project: Test (soroban_contract)\nDescription: A test escrow contract.\nObjective: Verify AI provider.',
    schema: ClarificationOutputSchema,
    context: { type: 'soroban_contract', description: 'A test escrow contract.' },
  };
}

function makeSpecRequest(): AIRequest<typeof ProjectSpecificationSchema> {
  return {
    workflow: 'specification',
    systemPrompt: 'Generate a structured ProjectSpecification JSON.',
    userPrompt: 'Project: Test',
    schema: ProjectSpecificationSchema,
    context: {
      input: {
        name: 'Test',
        type: 'soroban_contract',
        description: 'A test escrow contract for provider verification.',
        mainObjective: 'Verify AI provider',
        desiredFunctionality: ['Initialize'],
        technicalRequirements: [],
        constraints: [],
        targetNetwork: 'testnet',
      },
      answers: {},
    },
  };
}

afterEach(() => {
  responseOverride = null;
  calls.length = 0;
});

beforeEach(async () => {
  await startMock();
});

describe('OpenAICompatibleProvider (mock HTTP server)', () => {
  it('uses the configured baseUrl, appends /chat/completions, and sends Bearer auth', async () => {
    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    const res = await provider.completeStructured(makeClarifyRequest());

    expect(res.isDemo).toBe(false);
    expect(res.provider).toBe('openai_compatible');
    expect(res.model).toBe('gpt-4o-mini');
    expect(res.warnings).toEqual([]);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe('/chat/completions');
    expect(calls[0]!.headers.authorization).toBe('Bearer sk-test-key');
    expect(calls[0]!.headers['content-type']).toBe('application/json');

    const body = calls[0]!.body as {
      model: string;
      max_tokens: number;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe('gpt-4o-mini');
    expect(body.max_tokens).toBe(512);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]!.role).toBe('system');
    expect(body.messages[1]!.role).toBe('user');
  });

  it('parses structured JSON output and returns typed data', async () => {
    responseOverride = () => ({
      status: 200,
      body: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    id: 'q1',
                    question: 'What roles should authorize mutations?',
                    field: 'permissions',
                    required: true,
                    options: ['Admin', 'Arbiter'],
                    resolved: false,
                  },
                ],
                reasoning: 'Identified authorization boundaries.',
              }),
            },
          },
        ],
      },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    const res = await provider.completeStructured(makeClarifyRequest());

    expect(res.data.questions).toHaveLength(1);
    expect(res.data.questions[0]!.id).toBe('q1');
    expect(res.data.reasoning).toBe('Identified authorization boundaries.');
    expect(res.isDemo).toBe(false);
  });

  it('accepts trailing whitespace and newlines in the model JSON content', async () => {
    responseOverride = () => ({
      status: 200,
      body: {
        choices: [
          {
            message: {
              content: '\n  ' + JSON.stringify({ questions: [], reasoning: '  padded reasoning  ' }) + '\n\n',
            },
          },
        ],
      },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    const res = await provider.completeStructured(makeClarifyRequest());
    expect(res.data.questions).toEqual([]);
    expect(res.data.reasoning).toBe('  padded reasoning  ');
  });

  it('throws on non-OK HTTP status (provider error)', async () => {
    responseOverride = () => ({
      status: 401,
      body: { error: { message: 'Invalid API key' } },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-bad-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    await expect(provider.completeStructured(makeClarifyRequest())).rejects.toThrow(/AI provider HTTP 401/);
  });

  it('throws when the model returns empty content', async () => {
    responseOverride = () => ({
      status: 200,
      body: { choices: [{ message: { content: '' } }] },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    await expect(provider.completeStructured(makeClarifyRequest())).rejects.toThrow(/Empty response/);
  });

  it('throws when the model returns malformed JSON (no fabricated spec)', async () => {
    responseOverride = () => ({
      status: 200,
      body: {
        choices: [
          {
            message: {
              content: 'this is not json',
            },
          },
        ],
      },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    await expect(provider.completeStructured(makeSpecRequest())).rejects.toThrow();
  });

  it('throws when the model returns valid JSON that fails Zod schema validation', async () => {
    // Valid JSON but missing required `reasoning` and `questions` shape mismatch.
    responseOverride = () => ({
      status: 200,
      body: {
        choices: [
          {
            message: {
              content: JSON.stringify({ questions: 'not-an-array', reasoning: 123 }),
            },
          },
        ],
      },
    });

    const provider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    await expect(provider.completeStructured(makeClarifyRequest())).rejects.toThrow();
  });

  it('aborts when the provider exceeds the configured timeout', async () => {
    // Override the mock to never respond; rely on AbortController timeout.
    responseOverride = () => ({ status: 200, body: {} });
    const slowProvider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 150,
      maxTokens: 512,
    });

    // Replace the mock with a hanging server for this test.
    const hang = createServer((_req: IncomingMessage, res: ServerResponse) => {
      // never respond
      void res;
    });
    await new Promise<void>((resolve) => hang.listen(0, '127.0.0.1', resolve));
    const hangBase = `http://127.0.0.1:${(hang.address() as AddressInfo).port}`;

    const hangingProvider = new OpenAICompatibleProvider({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: hangBase,
      timeoutMs: 150,
      maxTokens: 512,
    });

    await expect(hangingProvider.completeStructured(makeClarifyRequest())).rejects.toThrow();
    await new Promise<void>((resolve) => hang.close(() => resolve()));
  });

  it('requires an API key for the OpenAI-compatible provider', () => {
    expect(() => new OpenAICompatibleProvider({ provider: 'openai_compatible', model: 'gpt-4o-mini', timeoutMs: 1000, maxTokens: 100 })).toThrow(/AI_PROVIDER_API_KEY is required/);
  });

  it('createAIEngine falls back to MockDemoProvider when provider is openai_compatible without a key', async () => {
    const { createAIEngine } = await import('../packages/ai-engine/src/index.js');
    const engine = createAIEngine({ provider: 'openai_compatible' });
    expect(engine.getProviderInfo().id).toBe('demo');
    expect(engine.getProviderInfo().isDemo).toBe(true);
  });

  it('createAIEngine selects OpenAICompatibleProvider when key is provided', async () => {
    const { createAIEngine } = await import('../packages/ai-engine/src/index.js');
    const engine = createAIEngine({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-key',
      baseUrl: baseUrl,
      timeoutMs: 5000,
      maxTokens: 512,
    });
    expect(engine.getProviderInfo().id).toBe('openai_compatible');
    expect(engine.getProviderInfo().isDemo).toBe(false);

    const res = await engine.clarifyRequirements({
      name: 'Test',
      type: 'soroban_contract',
      description: 'A test escrow contract for provider verification.',
      mainObjective: 'Verify AI provider',
      desiredFunctionality: ['Initialize'],
      targetNetwork: 'testnet',
    });
    expect(res.isDemo).toBe(false);
    expect(res.workflow).toBe('clarify');
  });

  it('MockDemoProvider remains usable independently and is deterministic', async () => {
    const mock = new MockDemoProvider();
    expect(mock.id).toBe('demo');
    expect(mock.isDemo).toBe(true);

    const r1 = await mock.completeStructured(makeClarifyRequest());
    const r2 = await mock.completeStructured(makeClarifyRequest());
    expect(r1.isDemo).toBe(true);
    expect(r1.data).toEqual(r2.data);
  });
});
