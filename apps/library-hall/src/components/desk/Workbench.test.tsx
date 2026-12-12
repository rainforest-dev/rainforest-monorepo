// @vitest-environment jsdom
import type { Dataset } from '@rainforest-dev/dashboard-kit';
import { LibraryI18nProvider } from '@rainforest-dev/library-shell';
import { cleanup, render, screen } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { DESK_INITIAL, type DeskState } from '@/lib/desk';
import { HALL_RESOURCES } from '@/locales';

import { Workbench } from './Workbench';

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

const noop = () => undefined;

beforeAll(() => {
  globalThis.__UI_SDK_STRICT__ = true;
  HTMLElement.prototype.showPopover = noop;
  HTMLElement.prototype.hidePopover = noop;
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = noop;
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  globalThis.ResizeObserver ??= class {
    observe = noop;
    unobserve = noop;
    disconnect = noop;
  };
  document.head.append(
    Object.assign(document.createElement('style'), {
      textContent: '[popover] { display: block !important }',
    }),
  );
});

afterEach(cleanup);

const dataset: Dataset = {
  id: 'library',
  label: 'Library',
  noun: { one: 'item', other: 'items' },
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'collection', label: 'Collection', type: 'category' },
    { name: 'creator', label: 'Creator', type: 'category' },
    { name: 'topic', label: 'Topic', type: 'tags' },
    { name: 'month', label: 'Month', type: 'month' },
  ],
  rows: [
    {
      id: 'book-1',
      title: 'Tide Tables',
      collection: 'Books',
      creator: 'Mara Quill',
      month: '2026-03',
      href: '/books/1',
    },
    {
      id: 'notebook-2',
      title: 'Harbour sketches',
      collection: 'Notebooks',
      month: '2026-04',
      href: '/notebooks/2',
    },
    {
      id: 'book-3',
      title: 'Salt Roads',
      collection: 'Books',
      href: '/books/3',
    },
  ],
};

let latest: DeskState = DESK_INITIAL;

function Desk() {
  const [state, setState] = useState<DeskState>(DESK_INITIAL);
  latest = state;
  return (
    <LibraryI18nProvider locale="en" resources={{ en: HALL_RESOURCES.en }}>
      <Workbench
        dataset={dataset}
        state={state}
        onChange={(patch) => setState((prev) => ({ ...prev, ...patch }))}
      />
    </LibraryI18nProvider>
  );
}

const agent = createAgent();
const onPage = () =>
  agent.snapshot().filter((e) => !e.offPage && e.component !== 'more');
// Not inside React's `act`: that holds re-renders until it returns, and the bridge waits for a
// controlled value to come back before it reports the step.
const run = (steps: { ref: string; action: string; args?: unknown[] }[]) =>
  agent.act({ steps });

describe('the desk, to an agent', () => {
  it('names every control it can find', () => {
    render(<Desk />);
    const components = onPage();
    for (const entry of components)
      expect(
        entry.label,
        `${entry.component} ${entry.ref} has no name`,
      ).toBeTruthy();
    const labels = components.map((entry) => entry.label);
    for (const label of ['Collection', 'Search titles', 'Group by', 'View'])
      expect(labels, `${label} is missing from the snapshot`).toContain(label);
  });

  it('changes each control through the same state a person changes', async () => {
    render(<Desk />);
    const result = await run([
      { ref: 'Collection', action: 'setValue', args: ['Books'] },
      { ref: 'Search titles', action: 'setValue', args: ['salt'] },
      { ref: 'Group by', action: 'setValue', args: ['Creator'] },
      { ref: 'View', action: 'setValue', args: ['List'] },
    ]);
    expect(result.ok, result.error?.message).toBe(true);
    expect(latest).toEqual({
      collection: 'Books',
      search: 'salt',
      groupBy: 'creator',
      view: 'list',
    });
    expect(screen.getByRole('status').textContent).toBe('1 item');
    expect(
      screen.getAllByRole('link').map((a) => a.getAttribute('href')),
    ).toEqual(['/books/3']);
  });

  it('lists a control’s choices from the page, not from the test', async () => {
    render(<Desk />);
    const found = await agent.query({ within: 'Collection' });
    if ('error' in found) throw new Error(found.error);
    expect(found[0]!.items?.map((item) => item.label)).toEqual([
      'All collections',
      'Books',
      'Notebooks',
    ]);
  });

  it('refuses a choice the control does not have and leaves the state alone', async () => {
    render(<Desk />);
    const result = await run([
      { ref: 'Group by', action: 'setValue', args: ['Publisher'] },
    ]);
    expect(result.ok).toBe(false);
    expect(latest.groupBy).toBe('collection');
  });

  it('offers each listed item as a link it can open by name', async () => {
    render(<Desk />);
    await run([{ ref: 'View', action: 'setValue', args: ['List'] }]);
    const links = onPage().filter((e) => e.label?.startsWith('Open '));
    expect(links.map((e) => e.label)).toEqual([
      'Open Tide Tables',
      'Open Harbour sketches',
      'Open Salt Roads',
    ]);
    for (const link of links) expect(link.actions).toContain('press');
  });
});
