// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ViewNode } from '../view/spec';
import { PageAgentView, type ToolResult, type ViewPhase } from './view';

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

const draw = (root: ViewNode, phase?: ViewPhase) =>
  render(
    <PageAgentView
      view={{ id: 'v', title: 'View', root, toolResults: results, phase }}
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

  it('draws a view the model is still writing, with an outline where a node is not ready', async () => {
    const { container } = draw(
      {
        type: 'section',
        children: [
          { type: 'h2', children: ['Read in Nov'] },
          { type: 'Car' },
          {} as ViewNode,
          { type: 'script', children: ['alert(1)'] },
        ],
      },
      'drawing',
    );
    await screen.findByRole('heading', { name: 'Read in Nov' });
    const view = container.querySelector('[data-page-agent-view]');
    expect(view?.getAttribute('data-phase')).toBe('drawing');
    // A half-written part name, a node with no type yet and a tag no view may have hold their
    // places as outlines.
    expect(container.querySelectorAll('[data-view-sketch]')).toHaveLength(3);
    expect(container.querySelector('script')).toBeNull();
  });

  it('keeps a named node, and what the reader did to it, when the model adds before it', async () => {
    const box = { type: 'input', id: 'note', props: { 'aria-label': 'Note' } };
    const view = (root: ViewNode) => (
      <PageAgentView
        view={{
          id: 'v',
          title: 'View',
          root,
          toolResults: [],
          phase: 'drawing',
        }}
      />
    );
    const { rerender } = render(view({ type: 'div', children: [box] }));
    const input = (await screen.findByRole('textbox', {
      name: 'Note',
    })) as HTMLInputElement;
    input.value = 'mine';
    rerender(
      view({ type: 'div', children: [{ type: 'h2', children: ['New'] }, box] }),
    );
    await screen.findByRole('heading', { name: 'New' });
    expect(screen.getByRole('textbox', { name: 'Note' })).toBe(input);
    expect(input.value).toBe('mine');
  });
});
