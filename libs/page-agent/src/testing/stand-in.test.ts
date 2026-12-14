import { afterEach, describe, expect, it } from 'vitest';

import { readConversation, startStandInModel } from './stand-in';

describe('stand-in model', () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it('reads the request and the tool calls since it', () => {
    expect(
      readConversation([
        { role: 'user', content: 'old' },
        { role: 'assistant', content: 'hi' },
        { role: 'user', content: [{ type: 'text', text: 'count' }] },
        {
          role: 'assistant',
          tool_calls: [
            { function: { name: 'get_coverage', arguments: '{"by":"month"}' } },
          ],
        },
        { role: 'tool', content: '{"totals":{"line":3}}' },
      ]),
    ).toEqual({
      request: 'count',
      calls: [
        {
          tool: 'get_coverage',
          input: { by: 'month' },
          output: { totals: { line: 3 } },
        },
      ],
    });
  });

  it('streams the scripted turn as an OpenAI-style chunk stream', async () => {
    const model = await startStandInModel(({ calls }) =>
      calls.length === 0
        ? { tool: 'get_coverage', input: {} }
        : { text: 'done' },
    );
    close = model.close;
    const response = await fetch(`${model.url}/chat/completions`, {
      method: 'POST',
      body: JSON.stringify({
        model: 'stand-in',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const body = await response.text();
    expect(body).toContain('"name":"get_coverage"');
    expect(body).toContain('"finish_reason":"tool_calls"');
    expect(body.trim().endsWith('data: [DONE]')).toBe(true);
  });
});
