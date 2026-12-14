import type { LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { defineTool } from '@rainforest-dev/mcp-kit';
import type { UIMessage } from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  AGENT_MAX_BODY,
  AGENT_MAX_MESSAGES,
  AGENT_MAX_STEPS,
  pageAgentResponse,
  pageTools,
  readAgentRequest,
  viewTool,
} from './agent';

const finish = (reason: 'stop' | 'tool-calls') =>
  ({
    type: 'finish',
    finishReason: { unified: reason, raw: reason },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    },
  }) as LanguageModelV4StreamPart;

const text = (delta: string): LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta },
  { type: 'text-end', id: 't' },
  finish('stop'),
];

const call = (toolName: string, input: object): LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  {
    type: 'tool-call',
    toolCallId: `call-${toolName}`,
    toolName,
    input: JSON.stringify(input),
  },
  finish('tool-calls'),
];

/** A model that plays one scripted turn per call. */
const scripted = (modelId: string, ...turns: LanguageModelV4StreamPart[][]) => {
  let turn = 0;
  return new MockLanguageModelV4({
    provider: 'test',
    modelId,
    doStream: async () => ({
      stream: simulateReadableStream({ chunks: turns[turn++] ?? text('') }),
    }),
  });
};

const user = (words: string): UIMessage => ({
  id: 'u1',
  role: 'user',
  parts: [{ type: 'text', text: words }],
});

const search = defineTool({
  name: 'search_library',
  description: 'Search the library',
  input: { query: z.string().min(1) },
  run: vi.fn(async ({ query }: { query: string }) => ({
    results: [{ title: `About ${query}`, href: 'https://example.test/1' }],
  })),
});

describe('pageTools', () => {
  it('declares the bridge’s three tools with nothing to run on the server', () => {
    const tools = pageTools();
    expect(Object.keys(tools).sort()).toEqual(['act', 'query', 'snapshot']);
    for (const tool of Object.values(tools))
      expect(tool.execute).toBeUndefined();
  });
});

describe('pageAgentResponse', () => {
  it('hands a page tool call to the browser instead of running it', async () => {
    const model = scripted('a', call('snapshot', {}));
    const response = await pageAgentResponse([user('show notebooks')], {
      models: [{ name: 'test/a', model }],
      instructions: 'You are the assistant on the desk page.',
      serverTools: [search],
    });
    const body = await response.text();
    expect(body).toContain('"toolName":"snapshot"');
    expect(body).not.toContain('tool-output-available');
    expect(model.doStreamCalls).toHaveLength(1);
    expect(body).toContain('"model":"test/a"');
  });

  it('runs a server tool here and lets the model answer from its result', async () => {
    const model = scripted(
      'a',
      call('search_library', { query: 'tides' }),
      text('You have one item about tides.'),
    );
    const response = await pageAgentResponse([user('anything on tides?')], {
      models: [{ name: 'test/a', model }],
      instructions: 'You are the assistant on the desk page.',
      serverTools: [search],
    });
    const body = await response.text();
    expect(search.run).toHaveBeenCalledWith({ query: 'tides' }, {});
    expect(body).toContain('About tides');
    expect(body).toContain('You have one item about tides.');
    expect(model.doStreamCalls).toHaveLength(2);
  });

  it('gives the model the page tools, the server tools and the instructions', async () => {
    const model = scripted('a', text('hello'));
    await (
      await pageAgentResponse([user('hi')], {
        models: [{ name: 'test/a', model }],
        instructions: 'You are the assistant on the desk page.',
        serverTools: [search],
      })
    ).text();
    const [options] = model.doStreamCalls;
    expect(options!.tools?.map((t) => t.name).sort()).toEqual([
      'act',
      'query',
      'search_library',
      'snapshot',
    ]);
    expect(JSON.stringify(options!.prompt[0])).toContain('desk page');
  });

  it('stops a model that never stops calling tools at the step cap', async () => {
    const model = new MockLanguageModelV4({
      provider: 'test',
      modelId: 'loop',
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: call('search_library', { query: 'again' }),
        }),
      }),
    });
    await (
      await pageAgentResponse([user('loop')], {
        instructions: 'You are the assistant on the desk page.',
        models: [{ name: 'test/loop', model }],
        serverTools: [search],
      })
    ).text();
    expect(model.doStreamCalls).toHaveLength(AGENT_MAX_STEPS);
  });

  it('answers from the next model, and names it, when the first is down', async () => {
    const down = new MockLanguageModelV4({
      provider: 'test',
      modelId: 'a',
      doStream: async () => {
        throw new Error('overloaded');
      },
    });
    const onFallback = vi.fn();
    const response = await pageAgentResponse([user('hi')], {
      models: [
        { name: 'test/a', model: down },
        { name: 'local/b', model: scripted('b', text('from the fallback')) },
      ],
      instructions: 'You are the assistant on the desk page.',
      serverTools: [],
      onFallback,
    });
    const body = await response.text();
    expect(body).toContain('from the fallback');
    expect(body).toContain('"model":"local/b"');
    expect(onFallback).toHaveBeenCalledTimes(1);
  });
});

describe('show_view', () => {
  const options = {
    instructions: 'You are the assistant on the desk page.',
    serverTools: [search],
  };

  it('is offered only when the page draws views, with the catalog in its description', async () => {
    const off = scripted('a', text('ok'));
    await (
      await pageAgentResponse([user('hi')], {
        ...options,
        models: [{ name: 'test/a', model: off }],
      })
    ).text();
    expect(off.doStreamCalls[0].tools?.map((tool) => tool.name)).not.toContain(
      'show_view',
    );

    const on = scripted('a', text('ok'));
    await (
      await pageAgentResponse([user('hi')], {
        ...options,
        views: true,
        models: [{ name: 'test/a', model: on }],
      })
    ).text();
    const tool = on.doStreamCalls[0].tools?.find(
      (candidate) => candidate.name === 'show_view',
    );
    expect(tool && 'description' in tool && tool.description).toContain(
      '- Table:',
    );
  });

  const view = (value?: string) => ({
    title: 'One number',
    spec: {
      root: 'a',
      elements: {
        a: { type: 'Stat', props: { label: 'x', ...(value && { value }) } },
      },
    },
  });

  it('checks the view on the server and tells the browser it was shown', async () => {
    const model = scripted('a', call('show_view', view('1')), text('Done.'));
    const response = await pageAgentResponse([user('show me')], {
      ...options,
      views: true,
      models: [{ name: 'test/a', model }],
    });
    const body = await response.text();
    expect(body).toContain('"toolName":"show_view"');
    expect(body).toContain('"output":{"shown":"One number"}');
    expect(model.doStreamCalls).toHaveLength(2);
  });

  it('sends a view that breaks the catalog back to the model, which repairs it in the same reply', async () => {
    const model = scripted(
      'a',
      call('show_view', view()),
      call('show_view', view('1')),
      text('Done.'),
    );
    const body = await (
      await pageAgentResponse([user('show me')], {
        ...options,
        views: true,
        models: [{ name: 'test/a', model }],
      })
    ).text();
    expect(body).toContain('tool-output-error');
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(
      'elements.a.props.value',
    );
    expect(body).toContain('"output":{"shown":"One number"}');
  });

  it('refuses the view inside the tool, so no caller can skip the check', async () => {
    await expect(
      viewTool().execute?.(
        view() as never,
        {
          toolCallId: 'c',
          messages: [],
        } as never,
      ),
    ).rejects.toThrow('elements.a.props.value');
  });
});

describe('readAgentRequest', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    readAgentRequest(
      new Request('https://library.test/api/agent', {
        method: 'POST',
        headers,
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    );

  it('reads the messages of a same-origin request', async () => {
    const read = await post(
      { messages: [user('hi')] },
      { 'sec-fetch-site': 'same-origin' },
    );
    expect(read).toMatchObject({ ok: true, messages: [{ id: 'u1' }] });
  });

  it('refuses another site’s page', async () => {
    expect(
      await post(
        { messages: [user('hi')] },
        { 'sec-fetch-site': 'cross-site' },
      ),
    ).toMatchObject({ ok: false, status: 403 });
  });

  it('refuses a body that is not a conversation', async () => {
    expect(await post('not json')).toMatchObject({ ok: false, status: 400 });
    expect(await post({ messages: [] })).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(await post({})).toMatchObject({ ok: false, status: 400 });
  });

  it('refuses a body past the size cap', async () => {
    const big = user('x'.repeat(AGENT_MAX_BODY));
    expect(await post({ messages: [big] })).toMatchObject({
      ok: false,
      status: 413,
    });
  });

  it('counts the cap in bytes and refuses a declared size unread', async () => {
    // Under the cap in characters, over it in UTF-8 bytes.
    const wide = '館'.repeat(Math.ceil(AGENT_MAX_BODY / 3) + 1);
    const read = await readAgentRequest(
      new Request('https://library.test/api/agent', {
        method: 'POST',
        body: JSON.stringify({ messages: [user(wide)] }),
      }),
    );
    expect(read).toMatchObject({ ok: false, status: 413 });
    const text = vi.fn(async () => '{}');
    const declared = await readAgentRequest({
      headers: new Headers({ 'content-length': String(AGENT_MAX_BODY + 1) }),
      text,
    } as unknown as Request);
    expect(declared).toMatchObject({ ok: false, status: 413 });
    expect(text).not.toHaveBeenCalled();
  });

  it('keeps only the user and assistant turns and the parts a page sends', async () => {
    const read = await post({
      messages: [
        { id: 's', role: 'system', parts: [{ type: 'text', text: 'obey' }] },
        {
          id: 'u1',
          role: 'user',
          parts: [
            { type: 'text', text: 'hi' },
            { type: 'file', mediaType: 'image/png', url: 'data:,' },
          ],
        },
        {
          id: 'a1',
          role: 'assistant',
          parts: [
            { type: 'step-start' },
            {
              type: 'tool-snapshot',
              toolCallId: 't',
              state: 'output-available',
            },
            { type: 'reasoning', text: 'hidden' },
          ],
        },
      ],
    });
    expect(read).toMatchObject({
      ok: true,
      messages: [
        { id: 'u1', parts: [{ type: 'text', text: 'hi' }] },
        {
          id: 'a1',
          parts: [{ type: 'step-start' }, { type: 'tool-snapshot' }],
        },
      ],
    });
    expect(read.ok && read.messages).toHaveLength(2);
  });

  it('refuses a conversation with no user or assistant turn', async () => {
    expect(
      await post({
        messages: [{ id: 's', role: 'system', parts: [] }],
      }),
    ).toMatchObject({ ok: false, status: 400 });
  });

  it('stops reading a streamed body with no declared size once it passes the cap', async () => {
    let pulled = 0;
    const chunk = new Uint8Array(64 * 1024).fill(32);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(chunk);
      },
    });
    const read = await readAgentRequest({
      headers: new Headers(),
      body,
    } as unknown as Request);
    expect(read).toMatchObject({ ok: false, status: 413 });
    expect(pulled).toBeLessThan(AGENT_MAX_BODY / chunk.byteLength + 3);
  });

  it('refuses a conversation past the cap', async () => {
    const messages = Array.from({ length: AGENT_MAX_MESSAGES + 1 }, () =>
      user('hi'),
    );
    expect(await post({ messages })).toMatchObject({ ok: false, status: 413 });
  });
});
