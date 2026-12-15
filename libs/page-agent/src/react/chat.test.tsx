// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import type { UIMessage } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clock, PageAgentChat, type PageAgentChatLabels } from './chat';
import { generationState } from './generation';
import type { usePageAgentChat } from './use-page-agent';

const labels = new Proxy({ tools: {}, suggestions: [] } as object, {
  get: (target, key) =>
    key in target
      ? (target as Record<string | symbol, unknown>)[key]
      : key === 'answeredBy'
        ? (model: string) => model
        : String(key),
}) as PageAgentChatLabels;

// jsdom has no layout, so the panel's scroll-to-latest needs a stand-in.
Element.prototype.scrollTo = () => undefined;

describe('PageAgentChat', () => {
  it('shows a reply written in Markdown as formatted text', () => {
    const chat = {
      messages: [
        {
          id: 'a',
          role: 'assistant',
          parts: [
            { type: 'text', text: 'You have **2** notebooks:\n\n- one\n- two' },
          ],
        },
      ],
      models: [],
      off: false,
      busy: false,
      tooLong: false,
      limited: false,
      error: undefined,
      generation: { stage: 'idle', busy: false, steps: [], view: null },
      timing: { since: null, steps: new Map() },
      send: () => true,
    } as unknown as ReturnType<typeof usePageAgentChat>;
    render(<PageAgentChat chat={chat} labels={labels} />);
    expect(screen.getByText('2').tagName).toBe('STRONG');
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(expect.arrayContaining(['one', 'two']));
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  afterEach(() => vi.useRealTimers());

  const busyChat = (
    state: string,
    timing: ReturnType<typeof usePageAgentChat>['timing'],
  ) => {
    const messages = [
      { id: 'u', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      {
        id: 'a',
        role: 'assistant',
        parts: [
          {
            type: 'tool-snapshot',
            toolCallId: 's1',
            state: 'output-available',
            input: {},
            output: {},
          },
          { type: 'tool-query', toolCallId: 'q1', state, input: {} },
        ],
      },
    ] as unknown as UIMessage[];
    return {
      messages,
      models: [],
      off: false,
      busy: true,
      ready: false,
      tooLong: false,
      limited: false,
      error: undefined,
      generation: generationState({ messages, busy: true, view: null }),
      timing,
      send: () => false,
    } as unknown as ReturnType<typeof usePageAgentChat>;
  };

  it('ticks finished steps, times the running one and the whole wait', () => {
    vi.useFakeTimers();
    const start = Date.now();
    const timing = {
      since: start,
      steps: new Map<string, { start: number; end?: number }>([
        ['s1', { start, end: start }],
        ['q1', { start }],
      ]),
    };
    const { container, rerender } = render(
      <PageAgentChat
        chat={busyChat('input-available', timing)}
        labels={labels}
      />,
    );
    const step = (tool: string) =>
      container.querySelector(`[data-tool="${tool}"]`)!
        .parentElement as HTMLElement;
    expect(step('snapshot').dataset.step).toBe('done');
    expect(step('query').dataset.step).toBe('running');
    act(() => vi.advanceTimersByTime(3000));
    expect(step('query').querySelector('[data-step-time]')?.textContent).toBe(
      '0:03',
    );
    expect(screen.getByRole('status').textContent).toContain('0:03');
    timing.steps.get('q1')!.end = start + 3000;
    rerender(
      <PageAgentChat
        chat={busyChat('output-available', timing)}
        labels={labels}
      />,
    );
    act(() => vi.advanceTimersByTime(5000));
    expect(step('query').dataset.step).toBe('done');
    // A finished step keeps the time it took.
    expect(step('query').querySelector('[data-step-time]')?.textContent).toBe(
      '0:03',
    );
    expect(screen.getByRole('status').textContent).toContain('0:08');
    expect(screen.getByRole('textbox').getAttribute('placeholder')).toBe(
      'draft',
    );
  });

  it('writes a span as m:ss', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65_400)).toBe('1:05');
  });

  it('folds a run of steps into one footprint line, opened by itself on a failure', () => {
    const tool = (name: string, id: string, state: string) => ({
      type: `tool-${name}`,
      toolCallId: id,
      state,
      input: {},
      ...(state === 'output-error' ? { errorText: 'no' } : { output: {} }),
    });
    const messages = [
      { id: 'u', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      {
        id: 'a',
        role: 'assistant',
        parts: [
          tool('search', 's1', 'output-available'),
          tool('search', 's2', 'output-available'),
          tool('render', 'r1', 'output-available'),
          { type: 'text', text: 'Here.' },
          tool('query', 'q1', 'output-error'),
        ],
      },
    ] as unknown as UIMessage[];
    const chat = {
      messages,
      models: [],
      off: false,
      busy: false,
      tooLong: false,
      limited: false,
      error: undefined,
      generation: generationState({ messages, busy: false, view: null }),
      timing: { since: null, steps: new Map() },
      send: () => true,
    } as unknown as ReturnType<typeof usePageAgentChat>;
    const { container } = render(<PageAgentChat chat={chat} labels={labels} />);
    const prints = [
      ...container.querySelectorAll<HTMLDetailsElement>('[data-footprint]'),
    ];
    expect(prints).toHaveLength(2);
    expect(
      prints[0]!.querySelector('[data-footprint-summary]')?.textContent,
    ).toBe('search ×2・render');
    expect(prints[0]!.open).toBe(false);
    expect(container.querySelector('[data-show-view]')?.textContent).toBe(
      'showView',
    );
    expect(prints[1]!.open).toBe(true);
    expect(prints[1]!.dataset.state).toBe('failed');
  });

  it('marks where the conversation moved page, and lets the page come off the next message', () => {
    const dropPage = vi.fn();
    const said = (id: string, text: string, path: string, title: string) => ({
      id,
      role: 'user',
      metadata: { page: { title, path } },
      parts: [{ type: 'text', text }],
    });
    const chat = {
      messages: [
        said('u1', 'my books', '/books', 'Books'),
        said('u2', 'and tags', '/books', 'Books'),
        said('u3', 'my notebooks', '/notebooks', 'Notebooks'),
      ],
      models: ['a'],
      off: false,
      busy: false,
      tooLong: false,
      limited: false,
      error: undefined,
      generation: { stage: 'idle', busy: false, steps: [], view: null },
      timing: { since: null, steps: new Map() },
      here: { title: 'Rack', path: '/rack' },
      page: { title: 'Rack', path: '/rack' },
      dropPage,
      send: () => true,
    } as unknown as ReturnType<typeof usePageAgentChat>;
    const { container } = render(
      <PageAgentChat
        chat={chat}
        labels={{
          ...labels,
          tools: {},
          suggestions: [],
          answeredBy: (m: string) => m,
          onPage: (title: string) => `On ${title}`,
          thisPage: 'This page:',
          dropPage: 'Leave it out',
        }}
      />,
    );
    // Once where the reader went to the notebooks, and once more for where they are now.
    expect(
      [...container.querySelectorAll('[data-page-divider]')].map(
        (line) => line.textContent,
      ),
    ).toEqual(['On Notebooks', 'On Rack']);
    expect(container.querySelector('[data-page-chip]')?.textContent).toContain(
      'This page: Rack',
    );
    act(() => screen.getByRole('button', { name: 'Leave it out' }).click());
    expect(dropPage).toHaveBeenCalled();
  });
});
