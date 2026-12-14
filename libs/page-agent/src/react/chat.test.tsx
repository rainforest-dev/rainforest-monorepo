// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageAgentChat, type PageAgentChatLabels } from './chat';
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
});
