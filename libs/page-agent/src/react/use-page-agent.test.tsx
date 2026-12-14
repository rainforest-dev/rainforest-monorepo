// @vitest-environment jsdom
import type { LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { UIMessage } from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pageAgentResponse } from '../server/agent';
import { type PageBridge, usePageAgentChat } from './use-page-agent';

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

let calls = 0;
const call = (toolName: string, input: object): LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  {
    type: 'tool-call',
    toolCallId: `call-${++calls}`,
    toolName,
    input: JSON.stringify(input),
  },
  finish('tool-calls'),
];

/** A model that plays one scripted step per request. */
function scripted(...steps: LanguageModelV4StreamPart[][]) {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: steps[Math.min(step++, steps.length - 1)],
      }),
    }),
  });
}

/** `fetch` for the hook: `GET` names one model, `POST` is the real route core over `model`. */
function serve(model: MockLanguageModelV4, status?: number) {
  const posts: UIMessage[][] = [];
  const fetchStub = vi.fn(async (_input: unknown, init?: RequestInit) => {
    if (!init?.method || init.method === 'GET')
      return Response.json({ models: ['test/a'] });
    if (status) return Response.json({ error: 'too large' }, { status });
    const { messages } = JSON.parse(String(init.body)) as {
      messages: UIMessage[];
    };
    posts.push(messages);
    return pageAgentResponse(messages, {
      instructions: 'test',
      models: [{ name: 'test/a', model }],
      serverTools: [],
      views: true,
    });
  });
  vi.stubGlobal('fetch', fetchStub);
  return posts;
}

const bridge = (over: Partial<PageBridge> = {}) =>
  ({
    snapshot: vi.fn(async () => [{ ref: 'c1', label: 'Collection' }]),
    query: vi.fn(async () => []),
    act: vi.fn(async () => ({ ok: true })),
    ...over,
  }) as unknown as PageBridge;

async function ready(agent = bridge()) {
  const hook = renderHook(() => usePageAgentChat({ api: '/api/agent', agent }));
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('usePageAgentChat', () => {
  it('runs a page tool on the bridge and sends the result back for the answer', async () => {
    const posts = serve(
      scripted(
        call('act', {
          steps: [{ ref: 'c1', action: 'setValue', args: ['Books'] }],
        }),
        text('Now showing books.'),
      ),
    );
    const agent = bridge();
    const { result } = await ready(agent);
    act(() => {
      result.current.send('only books');
    });
    await waitFor(() => expect(posts).toHaveLength(2));
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(agent.act).toHaveBeenCalledWith(
      { steps: [{ ref: 'c1', action: 'setValue', args: ['Books'] }] },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(JSON.stringify(posts[1])).toContain('"output":{"ok":true}');
    expect(JSON.stringify(result.current.messages)).toContain(
      'Now showing books.',
    );
  });

  it('tells the model when the bridge throws', async () => {
    const posts = serve(scripted(call('snapshot', {}), text('Sorry.')));
    const { result } = await ready(
      bridge({
        snapshot: vi.fn(async () => {
          throw new Error('page is gone');
        }) as never,
      }),
    );
    act(() => {
      result.current.send('look');
    });
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(JSON.stringify(posts[1])).toContain('page is gone');
  });

  it('draws the view the server accepted after the model repaired it', async () => {
    const view = (value?: string) => ({
      title: 'Total',
      spec: {
        root: 'a',
        elements: {
          a: {
            type: 'Stat',
            props: { label: 'Items', ...(value && { value }) },
          },
        },
      },
    });
    const posts = serve(
      scripted(
        call('show_view', view()),
        call('show_view', view('8')),
        text('Here is the total.'),
      ),
    );
    const { result } = await ready();
    act(() => {
      result.current.send('show the total');
    });
    await waitFor(() => expect(result.current.view?.title).toBe('Total'));
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(posts).toHaveLength(1);
    expect(result.current.view?.spec.elements.a.props).toEqual({
      label: 'Items',
      value: '8',
    });
    act(() => result.current.closeView());
    expect(result.current.view).toBeNull();
  });

  it('does not send again when the reply ends on a server tool', async () => {
    const posts = serve(
      scripted(
        ...Array.from({ length: 8 }, () =>
          call('show_view', {
            title: 'Total',
            spec: {
              root: 'a',
              elements: { a: { type: 'Stat', props: { label: 'Items' } } },
            },
          }),
        ),
      ),
    );
    const { result } = await ready();
    act(() => {
      result.current.send('show the total');
    });
    await waitFor(() => expect(result.current.busy).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(1);
    expect(result.current.view).toBeNull();
  });

  it('stops at a conversation the server calls too large until it is reset', async () => {
    serve(scripted(text('unused')), 413);
    const { result } = await ready();
    act(() => {
      result.current.send('one more');
    });
    await waitFor(() => expect(result.current.tooLong).toBe(true));
    expect(result.current.ready).toBe(false);
    expect(result.current.error).toBeUndefined();
    expect(result.current.send('again')).toBe(false);
    act(() => result.current.reset());
    expect(result.current.tooLong).toBe(false);
    expect(result.current.messages).toEqual([]);
  });

  it('says so when the server answers 429, and clears it on the next good reply', async () => {
    serve(scripted(text('unused')), 429);
    const { result } = await ready();
    act(() => {
      result.current.send('one more');
    });
    await waitFor(() => expect(result.current.limited).toBe(true));
    expect(result.current.error).toBeUndefined();
    serve(scripted(text('Here you go.')));
    await waitFor(() => expect(result.current.ready).toBe(true));
    act(() => {
      result.current.send('again');
    });
    await waitFor(() => expect(result.current.limited).toBe(false));
  });

  it('is off when the server names no model', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ models: [] })),
    );
    const { result } = renderHook(() =>
      usePageAgentChat({ api: '/api/agent', agent: bridge() }),
    );
    await waitFor(() => expect(result.current.off).toBe(true));
    expect(result.current.send('hello')).toBe(false);
  });
});
