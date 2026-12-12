import { describe, expect, it } from 'vitest';

import { isSafeHref } from './catalog';
import { checkView, readView } from './read';

const stat = (label: string) => ({
  type: 'Stat',
  props: { label, value: '8', hint: null },
});

const view = (elements: Record<string, unknown>, root = 'main') => ({
  title: 'At a glance',
  root,
  elements,
});

describe('readView', () => {
  it('reads a view whose elements and links all fit the catalog', () => {
    const read = readView(
      view({
        main: {
          type: 'Stack',
          props: { direction: null, gap: null },
          children: ['years', 'links'],
        },
        years: stat('Years'),
        links: {
          type: 'List',
          props: {
            items: [
              {
                title: 'Resume',
                subtitle: null,
                meta: null,
                href: '/resume',
              },
            ],
          },
        },
      }),
    );
    expect(read).toMatchObject({
      ok: true,
      view: {
        title: 'At a glance',
        spec: { root: 'main', elements: { years: { children: [] } } },
      },
    });
  });

  it('names what to fix in a component the catalog does not have', () => {
    const read = checkView(view({ main: { type: 'Script', props: {} } }));
    expect(read.ok).toBe(false);
    expect(JSON.stringify(read)).toContain('main.type');
  });

  it('refuses props that do not fit the component', () => {
    const read = checkView(
      view({ main: { type: 'Stat', props: { label: 3 } } }),
    );
    expect(read).toMatchObject({ ok: false });
    expect(JSON.stringify(read)).toContain('label');
  });

  it('refuses a child or a root that is not there', () => {
    expect(
      checkView(
        view({
          main: {
            type: 'Stack',
            props: { direction: null, gap: null },
            children: ['ghost'],
          },
        }),
      ),
    ).toMatchObject({ ok: false });
    expect(checkView(view({ a: stat('Years') }, 'missing'))).toMatchObject({
      ok: false,
    });
  });

  it('refuses a link that is not a site path or https', () => {
    const read = checkView(
      view({
        main: {
          type: 'Link',
          props: { label: 'Run', href: 'javascript:alert(1)' },
        },
      }),
    );
    expect(read).toMatchObject({ ok: false });
    expect(JSON.stringify(read)).toContain('javascript:');
  });
});

describe('isSafeHref', () => {
  it('allows site paths and https only', () => {
    expect(isSafeHref('/portfolio/a')).toBe(true);
    expect(isSafeHref('https://github.com/x')).toBe(true);
    expect(isSafeHref('//evil.test')).toBe(false);
    expect(isSafeHref('http://plain.test')).toBe(false);
    expect(isSafeHref('data:text/html,hi')).toBe(false);
    expect(isSafeHref('resume')).toBe(false);
  });
});
