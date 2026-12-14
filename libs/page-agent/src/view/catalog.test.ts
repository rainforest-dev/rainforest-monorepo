import { describe, expect, it } from 'vitest';

import { checkView, VIEW_MAX_ELEMENTS, viewComponentGuide } from './catalog';

const good = {
  title: 'Notebooks',
  spec: {
    root: 'page',
    elements: {
      page: { type: 'Column', props: {}, children: ['count', 'titles'] },
      count: { type: 'Stat', props: { label: 'Notebooks', value: '2' } },
      titles: {
        type: 'List',
        props: {
          items: [
            { title: 'Field notes', href: '/notebooks/1' },
            { title: 'Tide tables', detail: '12 pages' },
          ],
        },
      },
    },
  },
};

describe('checkView', () => {
  it('passes a timeline and tabs with one name per child', () => {
    const checked = checkView({
      title: 'Years',
      spec: {
        root: 'tabs',
        elements: {
          tabs: {
            type: 'Tabs',
            props: { label: 'Shelves', tabs: ['Read', 'Notes'] },
            children: ['read', 'notes'],
          },
          read: {
            type: 'Timeline',
            props: {
              items: [
                { title: 'Started the tide book', period: '2025' },
                { title: 'Finished it', period: '2026', detail: '12 notes' },
              ],
            },
          },
          notes: { type: 'Text', props: { text: 'Two notebooks.' } },
        },
      },
    });
    expect(checked.ok).toBe(true);
  });

  it('refuses tabs whose names do not match their children', () => {
    const checked = checkView({
      title: 'x',
      spec: {
        root: 'tabs',
        elements: {
          tabs: {
            type: 'Tabs',
            props: { label: 'Shelves', tabs: ['Read', 'Notes', 'Later'] },
            children: ['a', 'b'],
          },
          a: { type: 'Divider', props: {} },
          b: { type: 'Divider', props: {} },
        },
      },
    });
    expect(checked.ok).toBe(false);
    if (!checked.ok)
      expect(checked.issues.join('\n')).toContain('one tab name per child');
  });

  it('passes a view built from the catalog and fills in missing children', () => {
    const checked = checkView(good);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.view.title).toBe('Notebooks');
      expect(checked.view.spec.elements.count.children).toEqual([]);
    }
  });

  it('names an unknown component', () => {
    const checked = checkView({
      title: 'x',
      spec: { root: 'a', elements: { a: { type: 'Iframe', props: {} } } },
    });
    expect(checked).toMatchObject({ ok: false });
    if (!checked.ok) expect(checked.issues.join('\n')).toContain('type');
  });

  it("holds each element to its own component's props", () => {
    const checked = checkView({
      title: 'x',
      spec: {
        root: 'a',
        elements: { a: { type: 'Stat', props: { label: 'Books' } } },
      },
    });
    expect(checked.ok).toBe(false);
    if (!checked.ok)
      expect(checked.issues.join('\n')).toContain('elements.a.props.value');
  });

  it('refuses a child that does not exist and children on a leaf', () => {
    const missing = checkView({
      title: 'x',
      spec: {
        root: 'a',
        elements: { a: { type: 'Column', props: {}, children: ['ghost'] } },
      },
    });
    expect(missing.ok).toBe(false);
    const leaf = checkView({
      title: 'x',
      spec: {
        root: 'a',
        elements: {
          a: { type: 'Divider', props: {}, children: ['b'] },
          b: { type: 'Divider', props: {} },
        },
      },
    });
    expect(leaf).toMatchObject({ ok: false });
    if (!leaf.ok) expect(leaf.issues.join('\n')).toContain('takes no children');
  });

  it('refuses a cycle and an element placed twice', () => {
    const column = (children: string[]) => ({
      type: 'Column',
      props: {},
      children,
    });
    const cycle = checkView({
      title: 'x',
      spec: { root: 'a', elements: { a: column(['b']), b: column(['a']) } },
    });
    expect(cycle).toMatchObject({ ok: false });
    if (!cycle.ok) expect(cycle.issues.join('\n')).toContain('more than once');
    expect(
      checkView({
        title: 'x',
        spec: {
          root: 'a',
          elements: {
            a: column(['d', 'd']),
            d: { type: 'Divider', props: {} },
          },
        },
      }).ok,
    ).toBe(false);
  });

  it('refuses a link that is neither a site path nor https', () => {
    for (const href of ['javascript:alert(1)', '//evil.example', 'http://a.b'])
      expect(
        checkView({
          title: 'x',
          spec: {
            root: 'a',
            elements: { a: { type: 'Link', props: { text: 'go', href } } },
          },
        }).ok,
      ).toBe(false);
  });

  it('refuses a ragged table and a view past the size cap', () => {
    expect(
      checkView({
        title: 'x',
        spec: {
          root: 'a',
          elements: {
            a: {
              type: 'Table',
              props: { columns: ['Title', 'Year'], rows: [['Only one']] },
            },
          },
        },
      }).ok,
    ).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: VIEW_MAX_ELEMENTS }, (_, i) => [
        `d${i}`,
        { type: 'Divider', props: {} },
      ]),
    );
    expect(
      checkView({
        title: 'x',
        spec: {
          root: 'a',
          elements: {
            a: { type: 'Column', props: {}, children: Object.keys(many) },
            ...many,
          },
        },
      }).ok,
    ).toBe(false);
  });
});

describe('viewComponentGuide', () => {
  it('lists every component with its props for the model', () => {
    const guide = viewComponentGuide();
    expect(guide).toContain('- BarChart:');
    expect(guide).toContain('"usageHint"');
    expect(guide).toContain(
      '- Column: Stacks its children vertically. Takes children.',
    );
  });
});
