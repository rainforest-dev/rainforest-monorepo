// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { checkView } from '../view/catalog';
import { PageAgentView } from './view';

afterEach(cleanup);

describe('PageAgentView', () => {
  it('draws a checked view: headings, numbers, table cells, bars and links', () => {
    const checked = checkView({
      title: 'Shelves',
      spec: {
        root: 'page',
        elements: {
          page: {
            type: 'Column',
            props: {},
            children: ['heading', 'stats', 'table', 'chart', 'list'],
          },
          heading: {
            type: 'Text',
            props: { text: 'Two shelves', usageHint: 'h1' },
          },
          stats: { type: 'Grid', props: { columns: 2 }, children: ['books'] },
          books: {
            type: 'Card',
            props: { title: 'Books' },
            children: ['count'],
          },
          count: { type: 'Stat', props: { label: 'Titles', value: '14' } },
          table: {
            type: 'Table',
            props: {
              columns: ['Title', 'Year'],
              rows: [['Copper Tides', '2019']],
            },
          },
          chart: {
            type: 'BarChart',
            props: { bars: [{ label: 'Books', value: 14 }] },
          },
          list: {
            type: 'List',
            props: { items: [{ title: 'Copper Tides', href: '/books/7' }] },
          },
        },
      },
    });
    if (!checked.ok) throw new Error(checked.issues.join('\n'));
    render(<PageAgentView view={checked.view} />);
    expect(screen.getByRole('heading', { name: 'Two shelves' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Books' })).toBeTruthy();
    expect(screen.getByText('14', { selector: 'span.text-2xl' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Year' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '2019' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Copper Tides' }).getAttribute('href'),
    ).toBe('/books/7');
  });
});
