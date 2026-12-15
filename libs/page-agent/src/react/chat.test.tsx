// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clock, PageAgentChat, type PageAgentChatLabels } from './chat';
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

  const busyChat = (state: string) =>
    ({
      messages: [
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
            {
              type: 'tool-query',
              toolCallId: 'q1',
              state,
              input: {},
            },
          ],
        },
      ],
      models: [],
      off: false,
      busy: true,
      ready: false,
      tooLong: false,
      limited: false,
      error: undefined,
      send: () => false,
    }) as unknown as ReturnType<typeof usePageAgentChat>;

  it('ticks finished steps, times the running one and the whole wait', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(
      <PageAgentChat chat={busyChat('input-available')} labels={labels} />,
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
    rerender(
      <PageAgentChat chat={busyChat('output-available')} labels={labels} />,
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
});
