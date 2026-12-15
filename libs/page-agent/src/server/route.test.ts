import type { LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { defineTool } from '@rainforest-dev/mcp-kit';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { isReadOnlyTool, pageAgentHandlers } from './route';

const reply: LanguageModelV4StreamPart[] = [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'hi' },
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    finishReason: { unified: 'stop', raw: 'stop' },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    },
  },
];

const model = () =>
  new MockLanguageModelV4({
    provider: 'test',
    modelId: 'a',
    doStream: async () => ({
      stream: simulateReadableStream({ chunks: reply }),
    }),
  });

const read = defineTool({
  name: 'read_things',
  description: 'reads',
  input: { q: z.string() },
  annotations: { readOnlyHint: true },
  run: async () => ({}),
});
const write = defineTool({
  name: 'change_things',
  description: 'changes',
  input: { q: z.string() },
  annotations: { readOnlyHint: false },
  run: async () => ({}),
});

const post = () =>
  new Request('https://app.test/api/agent', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({
      messages: [
        { id: 'u', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      ],
    }),
  });

describe('pageAgentHandlers', () => {
  it('is off, and says so, with no model', async () => {
    const handlers = pageAgentHandlers({
      env: {},
      prefix: 'TEST_AGENT',
      name: 'test',
      instructions: 'A test page.',
    });
    expect(await handlers.GET().json()).toEqual({ models: [] });
    expect((await handlers.POST(post())).status).toBe(503);
  });

  it('gives the model only the read tools when readOnly', async () => {
    const m = model();
    const handlers = pageAgentHandlers({
      env: {},
      prefix: 'TEST_AGENT',
      name: 'test',
      instructions: 'A test page.',
      serverTools: () => [read, write],
      readOnly: true,
      models: { models: [{ name: 'test/a', model: m }], skipped: [] },
    });
    expect(await handlers.GET().json()).toEqual({ models: ['test/a'] });
    const body = await (await handlers.POST(post())).text();
    expect(body).toContain('hi');
    const names = m.doStreamCalls[0]?.tools?.map((tool) => tool.name);
    expect(names).toContain('read_things');
    expect(names).not.toContain('change_things');
    expect(names).toContain('render');
  });

  it('answers 429 past its limit', async () => {
    const handlers = pageAgentHandlers({
      env: {},
      prefix: 'TEST_AGENT',
      name: 'test',
      instructions: 'A test page.',
      models: { models: [{ name: 'test/a', model: model() }], skipped: [] },
      limit: () => ({ ok: false, scope: 'client', retryAfterSeconds: 7 }),
    });
    const response = await handlers.POST(post(), '1.2.3.4');
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('7');
  });

  it('takes a tool that says nothing about itself as one that changes things', () => {
    expect(isReadOnlyTool(read)).toBe(true);
    expect(isReadOnlyTool(write)).toBe(false);
    expect(isReadOnlyTool({ ...read, annotations: undefined })).toBe(false);
  });
});
