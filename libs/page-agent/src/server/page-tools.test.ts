import {
  defineTool,
  toolContent,
  ToolInputError,
} from '@rainforest-dev/mcp-kit';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { PAGE_TOOL_MAX_BODY, pageToolsHandlers } from './page-tools';

const count = defineTool({
  name: 'count_things',
  description: 'counts',
  input: { q: z.string().min(1) },
  annotations: { readOnlyHint: true },
  run: ({ q }) => {
    if (q === 'nothing') throw new ToolInputError('nothing to count');
    return { q, count: 3 };
  },
});
const picture = defineTool({
  name: 'picture',
  description: 'a picture',
  input: {},
  annotations: { readOnlyHint: true },
  run: () =>
    toolContent([
      { type: 'text', text: '{"page":1}' },
      { type: 'image', data: 'aGk=', mimeType: 'image/png' },
    ]),
});

const call = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://app.test/api/agent/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('pageToolsHandlers', () => {
  const handlers = () =>
    pageToolsHandlers({ name: 'test', tools: () => [count, picture] });

  it('lists the app tools with JSON schemas, and ui_sdk_docs', async () => {
    const { tools } = (await handlers().GET().json()) as {
      tools: { name: string; inputSchema: { properties: object } }[];
    };
    expect(tools.map((t) => t.name)).toEqual([
      'count_things',
      'picture',
      'ui_sdk_docs',
    ]);
    expect(tools[0]?.inputSchema.properties).toHaveProperty('q');
  });

  it('runs a tool and answers its result', async () => {
    const response = await handlers().POST(
      call({ name: 'count_things', input: { q: 'cats' } }),
    );
    expect(await response.json()).toEqual({ result: { q: 'cats', count: 3 } });
  });

  it('turns content blocks into data and leaves images out', async () => {
    const response = await handlers().POST(call({ name: 'picture' }));
    const { result } = (await response.json()) as { result: unknown[] };
    expect(result[0]).toEqual({ page: 1 });
    expect(JSON.stringify(result)).not.toContain('aGk=');
  });

  it('refuses a bad input, an unknown tool, a cross-site call and a large body', async () => {
    const h = handlers();
    expect(
      (await h.POST(call({ name: 'count_things', input: {} }))).status,
    ).toBe(400);
    expect(
      (await h.POST(call({ name: 'count_things', input: { q: 'nothing' } })))
        .status,
    ).toBe(400);
    expect((await h.POST(call({ name: 'delete_all' }))).status).toBe(404);
    expect(
      (
        await h.POST(
          call({ name: 'picture' }, { 'sec-fetch-site': 'cross-site' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await h.POST(
          call({
            name: 'picture',
            input: { x: 'a'.repeat(PAGE_TOOL_MAX_BODY) },
          }),
        )
      ).status,
    ).toBe(413);
  });

  it("answers ui_sdk_docs with a module's docs", async () => {
    const response = await handlers().POST(
      call({ name: 'ui_sdk_docs', input: { module: 'tabs' } }),
    );
    const { result } = (await response.json()) as { result: string };
    expect(result).toMatch(/Tabs/);
  });

  it('applies the per-visitor limit', async () => {
    const h = pageToolsHandlers({
      name: 'test',
      tools: () => [count],
      limit: () => ({ ok: false, scope: 'client', retryAfterSeconds: 9 }),
    });
    const response = await h.POST(
      call({ name: 'count_things', input: { q: 'a' } }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('9');
  });
});
