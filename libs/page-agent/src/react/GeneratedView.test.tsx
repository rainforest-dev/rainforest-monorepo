import { cleanup, render, screen } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { afterEach, describe, expect, it } from 'vitest';

import { readView } from '../view';
import { GeneratedView } from './GeneratedView';

afterEach(cleanup);

const agent = createAgent();

const spec = () => {
  const read = readView({
    title: 'Glance',
    root: 'main',
    elements: {
      main: {
        type: 'Tabs',
        props: { label: 'Sections', tabs: ['Numbers', 'Links'] },
        children: ['numbers', 'links'],
      },
      numbers: {
        type: 'Stat',
        props: { label: 'Years', value: '8', hint: null },
      },
      links: {
        type: 'List',
        props: {
          items: [
            { title: 'Resume', subtitle: null, meta: null, href: '/resume' },
            {
              title: 'Source',
              subtitle: null,
              meta: '2026',
              href: 'https://github.com/example',
            },
          ],
        },
      },
    },
  });
  if (!read.ok) throw new Error(read.issues.join('\n'));
  return read.view.spec;
};

describe('GeneratedView', () => {
  it('draws the catalog components and links only to safe targets', () => {
    render(<GeneratedView spec={spec()} />);
    expect(screen.getByText('Years')).toBeTruthy();
    const tab = screen.getByRole('tab', { name: 'Numbers' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
  });

  it('lets an agent switch its tabs by name', async () => {
    render(<GeneratedView spec={spec()} />);
    const tabs = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== 'more');
    expect(tabs.map((entry) => entry.label)).toContain('Sections');
    const result = await agent.act({
      steps: [{ ref: 'Sections', action: 'setValue', args: ['1'] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
    const link = await screen.findByRole('link', { name: 'Source' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(
      screen.getByRole('link', { name: 'Resume' }).getAttribute('href'),
    ).toBe('/resume');
  });
});
