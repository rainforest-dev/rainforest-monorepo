// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createPageBridge } from './presence';
import { usePageWebMcp, type WebMcpTool } from './webmcp';

/** A stand-in `document.modelContext` that keeps what the page registers. */
function standInContext() {
  const tools = new Map<string, WebMcpTool>();
  Object.defineProperty(document, 'modelContext', {
    configurable: true,
    value: {
      registerTool: (tool: WebMcpTool, { signal }: { signal: AbortSignal }) => {
        tools.set(tool.name, tool);
        signal.addEventListener('abort', () => tools.delete(tool.name));
        return Promise.resolve();
      },
    },
  });
  return tools;
}

/** The registered tool by name; a test fails here if the page did not offer it. */
function offered(tools: Map<string, WebMcpTool>, name: string): WebMcpTool {
  const tool = tools.get(name);
  if (!tool) throw new Error(`${name} was not registered`);
  return tool;
}

afterEach(() => {
  delete (document as { modelContext?: unknown }).modelContext;
  vi.unstubAllGlobals();
});

describe('usePageWebMcp', () => {
  it('offers render, draws a checked tree and refuses a bad one', async () => {
    const tools = standInContext();
    const { result, unmount } = renderHook(() => usePageWebMcp({}));
    const render = offered(tools, 'render');

    const refused = await act(() =>
      render.execute({ title: 'x', root: { type: 'script' } }),
    );
    expect(refused).toMatchObject({ shown: false });
    expect(result.current.view).toBeNull();

    const shown = await act(() =>
      render.execute({
        title: 'Counts',
        root: { type: 'p', children: [{ $data: '/-1/output/n' }] },
        data: { n: 4 },
      }),
    );
    expect(shown).toEqual({ shown: true });
    expect(result.current.view?.title).toBe('Counts');
    expect(result.current.view?.toolResults.at(-1)).toEqual({
      tool: 'render',
      input: null,
      output: { n: 4 },
    });

    unmount();
    expect(tools.size).toBe(0);
  });

  it('offers the app tools and keeps each answer for $data', async () => {
    const tools = standInContext();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Response.json({ result: { count: 3 } })
        : Response.json({
            tools: [
              {
                name: 'count_things',
                description: 'counts',
                inputSchema: { type: 'object' },
                annotations: { readOnlyHint: true },
              },
            ],
          }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() =>
      usePageWebMcp({ toolsApi: '/api/agent/tools' }),
    );
    await waitFor(() => expect(tools.has('count_things')).toBe(true));

    expect(await offered(tools, 'count_things').execute({ q: 'a' })).toEqual({
      count: 3,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/agent/tools',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'count_things', input: { q: 'a' } }),
      }),
    );
    await act(() =>
      offered(tools, 'render').execute({
        title: 't',
        root: { type: 'p', children: [{ $data: '/0/output/count' }] },
      }),
    );
    expect(result.current.view?.toolResults).toEqual([
      { tool: 'count_things', input: { q: 'a' }, output: { count: 3 } },
    ]);
  });

  it('shows each call as a footprint, and stop takes every tool back until resumed', async () => {
    const tools = standInContext();
    const bridge = createPageBridge();
    const { result } = renderHook(() => usePageWebMcp({ bridge }));
    expect([...tools.keys()].sort()).toEqual([
      'act',
      'query',
      'render',
      'snapshot',
    ]);

    await act(() =>
      offered(tools, 'render').execute({
        title: 'x',
        root: { type: 'script' },
      }),
    );
    await act(() =>
      offered(tools, 'render').execute({ title: 'ok', root: { type: 'p' } }),
    );
    expect(
      result.current.activity.map((call) => [call.tool, call.state]),
    ).toEqual([
      ['render', 'failed'],
      ['render', 'done'],
    ]);

    act(() => result.current.stop());
    expect(result.current.stopped).toBe(true);
    expect(tools.size).toBe(0);
    act(() => result.current.resume());
    expect(tools.has('render') && tools.has('act')).toBe(true);
  });

  it('does nothing in a browser without WebMCP', () => {
    const { result } = renderHook(() => usePageWebMcp({}));
    expect(result.current.view).toBeNull();
  });
});
