import { describe, expect, it } from 'vitest';
import { MockDemoProvider } from '../packages/ai-engine/src/index.js';

describe('Clarification policy (demo provider)', () => {
  it('asks at most 3 questions', async () => {
    const provider = new MockDemoProvider();
    const res = await provider.completeStructured({
      workflow: 'clarify',
      systemPrompt: 'x',
      userPrompt: 'y',
      schema: (await import('../packages/ai-engine/src/index.js')).ClarificationOutputSchema,
      context: { type: 'soroban_contract', description: 'escrow contract', mainObjective: 'escrow' },
    });
    expect(res.data.questions.length).toBeLessThanOrEqual(3);
  });

  it('skips questions already answered', async () => {
    const provider = new MockDemoProvider();
    const { ClarificationOutputSchema } = await import('../packages/ai-engine/src/index.js');
    const res = await provider.completeStructured({
      workflow: 'clarify',
      systemPrompt: 'x',
      userPrompt: 'y',
      schema: ClarificationOutputSchema,
      context: {
        type: 'soroban_contract',
        description: 'escrow contract with arbiter and token',
        mainObjective: 'escrow',
        answers: { q_auth: 'Admin', q_asset: 'Yes' },
      },
    });
    const ids = res.data.questions.map((q: { id: string }) => q.id);
    expect(ids).not.toContain('q_auth');
    expect(ids).not.toContain('q_asset');
  });

  it('returns assumptions array', async () => {
    const provider = new MockDemoProvider();
    const { ClarificationOutputSchema } = await import('../packages/ai-engine/src/index.js');
    const res = await provider.completeStructured({
      workflow: 'clarify',
      systemPrompt: 'x',
      userPrompt: 'y',
      schema: ClarificationOutputSchema,
      context: { type: 'soroban_contract', description: 'escrow contract with arbiter and token and deadline', mainObjective: 'escrow' },
    });
    expect(Array.isArray(res.data.assumptions)).toBe(true);
  });
});