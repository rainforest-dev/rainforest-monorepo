import { describe, expect, it } from 'vitest';

import { agentModels } from './models';

describe('agentModels', () => {
  it('is empty, so the assistant is off, when nothing is set', () => {
    expect(agentModels({}, 'DESK_AGENT')).toEqual({ models: [], skipped: [] });
  });

  it('builds the chain in the order written, keeping colons in a model id', () => {
    const { models, skipped } = agentModels(
      {
        DESK_AGENT_MODELS:
          ' anthropic/claude-sonnet-5-5 , local/gemma4:12b-mlx ',
        ANTHROPIC_API_KEY: 'test-key',
        DESK_AGENT_LOCAL_URL: 'http://127.0.0.1:11434/v1/',
      },
      'DESK_AGENT',
    );
    expect(skipped).toEqual([]);
    expect(models.map((m) => m.name)).toEqual([
      'anthropic/claude-sonnet-5-5',
      'local/gemma4:12b-mlx',
    ]);
    expect(models.map((m) => m.model.modelId)).toEqual([
      'claude-sonnet-5-5',
      'gemma4:12b-mlx',
    ]);
  });

  it('reads only the variables under its own prefix', () => {
    const env = {
      DESK_AGENT_MODELS: 'local/a',
      DESK_AGENT_LOCAL_URL: 'http://127.0.0.1:1/v1',
    };
    expect(agentModels(env, 'SITE_AGENT').models).toEqual([]);
    expect(agentModels(env, 'DESK_AGENT').models).toHaveLength(1);
  });

  it('skips an entry that lacks its settings and keeps the rest', () => {
    const { models, skipped } = agentModels(
      {
        DESK_AGENT_MODELS:
          'anthropic/claude-sonnet-5-5,local/gemma4:12b-mlx,hermes/x,nonsense',
        DESK_AGENT_LOCAL_URL: 'http://127.0.0.1:11434/v1',
      },
      'DESK_AGENT',
    );
    expect(models.map((m) => m.name)).toEqual(['local/gemma4:12b-mlx']);
    expect(skipped).toEqual([
      'anthropic/claude-sonnet-5-5: ANTHROPIC_API_KEY is not set',
      'hermes/x: unknown provider hermes',
      'nonsense: expected provider/model',
    ]);
  });
});
