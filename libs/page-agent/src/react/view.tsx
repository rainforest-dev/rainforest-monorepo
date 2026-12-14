import {
  type ComponentType,
  createElement,
  Fragment,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useState,
} from 'react';

import {
  blockedProp,
  checkViewSpec,
  isHtmlTag,
  resolveValue,
  SCENE,
  type Scope,
  UI_SDK_PART_NAMES,
  type ViewNode,
} from '../view/spec';

/** What the agent rendered, and the tool results its `$data` references read. */
export interface PageView {
  id: string;
  title: string;
  root: ViewNode;
  toolResults: readonly ToolResult[];
}

export interface ToolResult {
  tool: string;
  input: unknown;
  output: unknown;
}

type Parts = Readonly<Record<string, unknown>>;

/** The ui-sdk parts, loaded with the first view: a page that never shows one never pays for them. */
let partsPromise: Promise<Parts> | undefined;
function loadParts(): Promise<Parts> {
  partsPromise ??= import('./ui-sdk-parts.gen').then((m) => m.UI_SDK_PARTS);
  return partsPromise;
}

/** A 3D canvas, with three.js loaded only for a view that has one. */
const ThreeScene = lazy(() => import('./three-scene'));

/** React props from a node's JSON props: references filled in, and nothing that runs code. */
function toProps(
  props: Record<string, unknown> | undefined,
  scope: Scope,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(props ?? {})) {
    const value = resolveValue(raw, scope);
    if (blockedProp(name, value)) continue;
    out[name] = value;
  }
  return out;
}

function drawNode(
  node: ViewNode | unknown,
  parts: Parts,
  scope: Scope,
  key: string,
): ReactNode {
  if (node === null || node === undefined) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (typeof node !== 'object' || Array.isArray(node)) return null;
  const ref = resolveValue(node, scope);
  // A bare reference stands for its value, drawn as text.
  if (ref === null || typeof ref !== 'object' || !('type' in ref))
    return typeof ref === 'string' || typeof ref === 'number'
      ? ref
      : ref === undefined
        ? null
        : JSON.stringify(ref);
  const { type, props, children } = node as {
    type: string;
    props?: Record<string, unknown>;
    children?: unknown[];
  };
  const kids = (inner: Scope) =>
    (children ?? []).map((child, i) =>
      drawNode(child, parts, inner, `${key}.${i}`),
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
  if (type === SCENE)
    return createElement(
      Suspense,
      { key, fallback: null },
      createElement(ThreeScene, {
        node: node as Parameters<typeof ThreeScene>[0]['node'],
        scope,
      }),
    );
  const component = UI_SDK_PART_NAMES.has(type)
    ? (parts[type] as ComponentType | undefined)
    : isHtmlTag(type)
      ? type
      : undefined;
  if (!component) return null;
  return createElement(
    component,
    { ...toProps(props, scope), key },
    ...kids(scope),
  );
}

/**
 * What the agent rendered, drawn with the real ui-sdk parts in the page itself, so it takes the
 * page's theme and the agent can read and work its controls like the page's own.
 */
export function PageAgentView({ view }: { view: PageView }) {
  const [parts, setParts] = useState<Parts | null>(null);
  useEffect(() => {
    let live = true;
    void loadParts().then((loaded) => live && setParts(loaded));
    return () => {
      live = false;
    };
  }, []);
  if (!parts) return null;
  if (checkViewSpec(view).length > 0) return null;
  return (
    <div data-page-agent-view className="flex flex-col gap-3">
      {drawNode(view.root, parts, { data: view.toolResults }, 'root')}
    </div>
  );
}
