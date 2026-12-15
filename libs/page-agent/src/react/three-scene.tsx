import { threeComponents } from '@json-render/react-three-fiber';
import { Canvas } from '@react-three/fiber';
import {
  type ComponentType,
  createElement,
  Fragment,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  blockedProp,
  resolveValue,
  type Scope,
  THREE_PART_NAMES,
} from '../view/spec';

/**
 * A `Scene` node: a three.js canvas whose children are the 3D parts of
 * `@json-render/react-three-fiber`. This module and three.js load only when a view has a scene.
 */

type Node = {
  type: string;
  props?: Record<string, unknown>;
  children?: unknown[];
};

const PARTS = threeComponents as unknown as Readonly<
  Record<string, ComponentType<{ props: unknown; children?: ReactNode }>>
>;

/**
 * three.js reads hex, rgb() and named colours, not `var(--chart-1)` or the oklch() the theme
 * resolves to. Paint the colour once on a 1x1 canvas and read the pixel back as rgb().
 */
function cssColor(value: string, host: Element): string {
  if (!/var\(|oklch|oklab|color-mix|lab\(|lch\(/i.test(value)) return value;
  const probe = document.createElement('span');
  probe.style.color = value;
  host.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return computed;
  ctx.fillStyle = computed;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

function withColors(value: unknown, host: Element): unknown {
  if (typeof value === 'string') return cssColor(value, host);
  if (Array.isArray(value)) return value.map((v) => withColors(v, host));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, withColors(v, host)]),
  );
}

function partProps(
  props: Record<string, unknown> | undefined,
  scope: Scope,
  host: Element,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(props ?? {})) {
    const value = resolveValue(raw, scope);
    if (blockedProp(name, value)) continue;
    out[name] = withColors(value, host);
  }
  return out;
}

function draw3d(
  node: unknown,
  scope: Scope,
  key: string,
  host: Element,
): ReactNode {
  if (node === null || typeof node !== 'object' || Array.isArray(node))
    return null;
  const { type, props, children } = node as Node;
  const kids = (inner: Scope) =>
    (children ?? []).map((child, i) =>
      draw3d(child, inner, `${key}.${i}`, host),
    );
  if (type === '$each') {
    const items = resolveValue(props?.['items'], scope);
    return createElement(
      Fragment,
      { key },
      ...(Array.isArray(items) ? items : []).map((item, index) =>
        createElement(
          Fragment,
          { key: `${key}#${index}` },
          ...kids({ ...scope, item, index }),
        ),
      ),
    );
  }
  const part = THREE_PART_NAMES.has(type) ? PARTS[type] : undefined;
  if (!part) return null;
  const inner = kids(scope);
  return createElement(part, {
    key,
    props: partProps(props, scope, host),
    children: inner.length > 0 ? inner : undefined,
  });
}

export default function ThreeScene({
  node,
  scope,
}: {
  node: Node;
  scope: Scope;
}) {
  const host = useRef<HTMLDivElement>(null);
  // Colours resolve against the page's theme, so the scene waits for its box to be in the page.
  const [ready, setReady] = useState<Element | null>(null);
  useLayoutEffect(() => setReady(host.current), []);
  const props = node.props ?? {};
  const height = typeof props['height'] === 'number' ? props['height'] : 360;
  const camera = (resolveValue(props['camera'], scope) ?? {
    position: [5, 5, 5],
    fov: 50,
  }) as { position?: [number, number, number]; fov?: number };
  const background = resolveValue(props['background'], scope);
  return (
    <div
      ref={host}
      data-page-agent-scene
      style={{ height, width: '100%' }}
      className="border-border overflow-hidden rounded-[var(--radius)] border"
    >
      {ready && (
        <Canvas camera={camera}>
          {typeof background === 'string' && (
            <color attach="background" args={[cssColor(background, ready)]} />
          )}
          {(node.children ?? []).map((child, i) =>
            draw3d(child, scope, `scene.${i}`, ready),
          )}
        </Canvas>
      )}
    </div>
  );
}
