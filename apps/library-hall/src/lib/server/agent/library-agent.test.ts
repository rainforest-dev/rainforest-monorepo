import { describe, expect, it } from 'vitest';

import { libraryAgentHandlers } from './library-agent';

const post = (body: unknown) =>
  new Request('https://library.test/api/agent', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('libraryAgentHandlers', () => {
  it('lists no model and refuses to chat when none is configured', async () => {
    const desk = libraryAgentHandlers({});
    expect(await desk.GET().json()).toEqual({ models: [] });
    const response = await desk.POST(post({ messages: [] }));
    expect(response.status).toBe(503);
  });

  it('lists the chain in order, leaving out what lacks its settings', async () => {
    const desk = libraryAgentHandlers({
      LIBRARY_AGENT_MODELS: 'anthropic/claude-sonnet-5-5,local/gemma4:12b-mlx',
      LIBRARY_AGENT_LOCAL_URL: 'http://127.0.0.1:1/v1',
    });
    const response = desk.GET();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ models: ['local/gemma4:12b-mlx'] });
  });

  it('checks the request before any model is called', async () => {
    const desk = libraryAgentHandlers({
      LIBRARY_AGENT_MODELS: 'local/gemma4:12b-mlx',
      LIBRARY_AGENT_LOCAL_URL: 'http://127.0.0.1:1/v1',
    });
    expect((await desk.POST(post({ messages: [] }))).status).toBe(400);
  });
});
