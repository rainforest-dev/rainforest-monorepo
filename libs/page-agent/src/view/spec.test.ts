import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { checkViewSpec, pointer, resolveValue } from './spec';
import { UI_SDK_COMPONENTS, UI_SDK_VERSION } from './ui-sdk-components.gen';

describe('checkViewSpec', () => {
  it('takes ui-sdk parts, HTML, SVG, data references and $each', () => {
    expect(
      checkViewSpec({
        root: {
          type: 'div',
          children: [
            { type: 'Meter', props: { value: { $data: '/0/output/n' } } },
            { type: 'svg', children: [{ type: 'circle', props: { r: 4 } }] },
            {
              type: '$each',
              props: { items: [1, 2] },
              children: [{ $item: '' }, { $index: true }],
            },
            'text',
            3,
            null,
          ],
        },
      }),
    ).toEqual([]);
  });

  it('names what cannot be drawn, and where', () => {
    expect(
      checkViewSpec({
        root: {
          type: 'div',
          props: { onClick: 'x', dangerouslySetInnerHTML: {} },
          children: [
            { type: 'Tabz' },
            { type: 'script' },
            { type: 'a', props: { href: 'javascript:alert(1)' } },
            { type: '$each' },
          ],
        },
      }),
    ).toEqual([
      'root.props.onClick: a view carries no event handlers',
      'root.props.dangerouslySetInnerHTML is not allowed',
      "root.children[0]: Tabz is not a ui-sdk part; call ui_sdk_docs for a component's parts",
      'root.children[1]: <script> is not allowed in a view',
      'root.children[2].props.href: this kind of URL is not allowed',
      'root.children[3]: $each needs props.items',
    ]);
    expect(checkViewSpec({})).toEqual(['spec needs a root node']);
  });
});

describe('pointer and resolveValue', () => {
  const data = [{ output: { a: [1, 2, 3] } }, { output: 'last' }];
  it('reads JSON pointers, counting a negative index from the end', () => {
    expect(pointer(data, '/0/output/a/1')).toBe(2);
    expect(pointer(data, '/-1/output')).toBe('last');
    expect(pointer(data, '/9/output')).toBeUndefined();
  });
  it('fills references anywhere in a value', () => {
    expect(
      resolveValue(
        {
          x: { $data: '/0/output/a/-1' },
          y: [{ $item: '/k' }],
          i: { $index: true },
        },
        { data, item: { k: 'v' }, index: 4 },
      ),
    ).toEqual({ x: 3, y: ['v'], i: 4 });
  });
});

describe('ui-sdk.gen', () => {
  it('was generated from the installed @ui-sdk/react', () => {
    const require = createRequire(import.meta.url);
    const { version } = require('@ui-sdk/react/package.json') as {
      version: string;
    };
    // On a mismatch: node libs/page-agent/scripts/ui-sdk-gen.mjs
    expect(UI_SDK_VERSION).toBe(version);
    expect(UI_SDK_COMPONENTS['tabs']).toContain('TabsPanel');
  });
});
