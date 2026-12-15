import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import {
  checkViewSpec,
  nodeIds as ids,
  pointer,
  replaceNode as swap,
  resolveValue,
} from './spec';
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

describe('checkViewSpec with a 3D Scene', () => {
  it('takes 3D parts inside a Scene, with data in their props', () => {
    expect(
      checkViewSpec({
        root: {
          type: 'div',
          children: [
            {
              type: 'Scene',
              props: { height: 300, background: 'var(--background)' },
              children: [
                { type: 'AmbientLight', props: { intensity: 0.5 } },
                {
                  type: '$each',
                  props: { items: { $data: '/0/output/items' } },
                  children: [
                    {
                      type: 'Float',
                      children: [
                        {
                          type: 'Box',
                          props: {
                            position: [{ $index: true }, 0, 0],
                            material: { color: 'var(--chart-1)' },
                          },
                        },
                      ],
                    },
                  ],
                },
                { type: 'Model', props: { url: '/models/shelf.glb' } },
              ],
            },
          ],
        },
      }),
    ).toEqual([]);
  });

  it('names what a Scene cannot hold, and 3D parts outside one', () => {
    const issues = checkViewSpec({
      root: {
        type: 'div',
        children: [
          { type: 'Box' },
          {
            type: 'Scene',
            children: [
              { type: 'div' },
              'hi',
              { type: 'Box', props: { position: 'up', colour: 'red' } },
              { type: 'Sphere', children: [{ type: 'Box' }] },
              { type: 'Model', props: { url: 'https://evil.test/a.glb' } },
              { type: 'GaussianSplat', props: { src: '//evil.test/a.splat' } },
              { type: 'Scene' },
            ],
          },
        ],
      },
    });
    expect(issues).toEqual([
      'root.children[0]: Box is a 3D part; put it inside a Scene',
      expect.stringMatching(
        /^root.children\[1\].children\[0\]: div cannot go inside a Scene/,
      ),
      'root.children[1].children[1]: text cannot go inside a Scene; use Text3D or HtmlLabel',
      expect.stringMatching(
        /^root.children\[1\].children\[2\].props.position: /,
      ),
      expect.stringMatching(
        /^root.children\[1\].children\[2\].props.colour: Box has no such prop/,
      ),
      'root.children[1].children[3]: Sphere holds no children',
      'root.children[1].children[4].props.url: a file from this site only, as a path starting with /',
      'root.children[1].children[5].props.src: a file from this site only, as a path starting with /',
      'root.children[1].children[6]: a Scene cannot hold another Scene',
    ]);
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

describe('node ids', () => {
  const tree = {
    type: 'div',
    id: 'all',
    children: [
      'x',
      { type: 'p', id: 'one' },
      { type: 'ul', children: [{ type: 'li', id: 'two' }] },
    ],
  };
  it('lists every id in order', () => {
    expect(ids(tree)).toEqual(['all', 'one', 'two']);
  });
  it('swaps the node of an id and leaves the rest as it was', () => {
    const next = swap(tree, 'two', { type: 'b' }) as typeof tree;
    expect(JSON.stringify(next)).toContain('"type":"b"');
    expect(next.children[1]).toBe(tree.children[1]);
    expect(swap(tree, 'none', { type: 'b' })).toBeNull();
  });
});
