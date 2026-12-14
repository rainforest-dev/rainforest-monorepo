// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ViewNode } from '../view/spec';
import { PageAgentView, type ToolResult } from './view';

afterEach(cleanup);

const results: ToolResult[] = [
  {
    tool: 'search_library',
    input: { query: 'go' },
    output: {
      results: [
        { title: 'The Go Programming Language', href: '/books/1' },
        { title: 'Learning Go', href: '/books/2' },
      ],
    },
  },
];

const draw = (root: ViewNode) =>
  render(
    <PageAgentView
      view={{ id: 'v', title: 'View', root, toolResults: results }}
    />,
  );

describe('PageAgentView', () => {
  it('draws real ui-sdk parts beside plain HTML', async () => {
    draw({
      type: 'Tabs',
      props: { defaultValue: 'books' },
      children: [
        {
          type: 'TabsList',
          props: { 'aria-label': 'Shelves' },
          children: [
            { type: 'TabsTab', props: { value: 'books' }, children: ['Books'] },
          ],
        },
        {
          type: 'TabsPanel',
          props: { value: 'books' },
          children: [{ type: 'h2', children: ['Two books'] }],
        },
      ],
    });
    // The first view loads every ui-sdk module, which takes over a second on a CI runner.
    const tab = await screen.findByRole(
      'tab',
      { name: 'Books' },
      { timeout: 10_000 },
    );
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Two books' })).toBeTruthy();
  });

  it('fills $data and repeats $each over the tool results', async () => {
    draw({
      type: 'ul',
      children: [
        {
          type: '$each',
          props: { items: { $data: '/0/output/results' } },
          children: [
            {
              type: 'li',
              children: [
                {
                  type: 'a',
                  props: { href: { $item: '/href' } },
                  children: [{ $item: '/title' }],
                },
              ],
            },
          ],
        },
      ],
    });
    const links = await screen.findAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['The Go Programming Language', '/books/1'],
      ['Learning Go', '/books/2'],
    ]);
  });

  it('draws nothing for a tree the server would refuse', async () => {
    const { container } = draw({ type: 'script', children: ['alert(1)'] });
    await new Promise((r) => setTimeout(r, 50));
    expect(container.innerHTML).toBe('');
  });
});
