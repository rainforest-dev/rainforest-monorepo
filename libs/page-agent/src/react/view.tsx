import {
  Component,
  type ComponentType,
  createElement,
  Fragment,
  lazy,
  type ReactNode,
  Suspense,
  useDeferredValue,
  useEffect,
  useState,
} from 'react';

import {
  blockedProp,
  blockedTag,
  checkViewSpec,
  isHtmlTag,
  isReference,
  resolveValue,
  SCENE,
  type Scope,
  UI_SDK_PART_NAMES,
  type ViewNode,
} from '../view/spec';

/**
 * Where a view is in its making. `drawing`: the model is still writing it, and the page draws
 * what has arrived. `refused`: the server sent it back with what to fix, and the model is at it.
 * `done` (or none): drawn as it is.
 */
export type ViewPhase = 'drawing' | 'refused' | 'done';

/** What the agent rendered, and the tool results its `$data` references read. */
export interface PageView {
  id: string;
  title: string;
  root: ViewNode;
  toolResults: readonly ToolResult[];
  phase?: ViewPhase;
}

export interface ToolResult {
  tool: string;
  input: unknown;
  output: unknown;
}

type Parts = Readonly<Record<string, unknown>>;

/** The ui-sdk parts, loaded with the first view: a page that never shows one never pays for them. */
let partsPromise: Promise<Parts> | undefined;
/** Starts loading the ui-sdk parts, as soon as a view is likely, so it can draw on arrival. */
export function loadParts(): Promise<Parts> {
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

/**
 * One node that failed to draw, like a part given half its props while the model is still
 * writing them, shows as an outline in its place instead of taking the whole view down.
 */
class NodeBoundary extends Component<
  { reset: string; children?: ReactNode },
  { failed: string | null }
> {
  override state = { failed: null as string | null };
  static getDerivedStateFromError() {
    return { failed: '' };
  }
  static getDerivedStateFromProps(
    props: { reset: string },
    state: { failed: string | null },
  ) {
    if (state.failed === '') return { failed: props.reset };
    if (state.failed !== null && state.failed !== props.reset)
      return { failed: null };
    return null;
  }
  override render() {
    return this.state.failed === null ? (
      this.props.children
    ) : (
      <span data-view-sketch />
    );
  }
}

/** A node not yet drawable, like a type still half written: its outline holds the place. */
const sketch = (key: string) =>
  createElement('span', { key, 'data-view-sketch': true });

function drawNode(
  node: ViewNode | unknown,
  parts: Parts,
  scope: Scope,
  key: string,
  drawing: boolean,
): ReactNode {
  if (node === null || node === undefined) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (typeof node !== 'object' || Array.isArray(node)) return null;
  // A node whose type has not arrived yet holds its place.
  if (
    !isReference(node) &&
    typeof (node as { type?: unknown }).type !== 'string'
  )
    return drawing ? sketch(key) : null;
  const ref = resolveValue(node, scope);
  // A bare reference stands for its value, drawn as text.
  if (ref === null || typeof ref !== 'object' || !('type' in ref))
    return typeof ref === 'string' || typeof ref === 'number'
      ? ref
      : ref === undefined
        ? null
        : JSON.stringify(ref);
  const { type, id, props, children } = node as {
    type: unknown;
    id?: unknown;
    props?: Record<string, unknown>;
    children?: unknown[];
  };
  if (typeof type !== 'string') return null;
  // A node the model named keeps its key wherever it moves, so a redraw keeps it and its state.
  const own = typeof id === 'string' && id ? `#${id}` : key;
  const kids = (inner: Scope) =>
    (Array.isArray(children) ? children : []).map((child, i) =>
      drawNode(child, parts, inner, `${own}.${i}`, drawing),
    );
  if (type === '$each') {
    const items = resolveValue(props?.['items'], scope);
    return createElement(
      Fragment,
      { key: own },
      ...(Array.isArray(items) ? items : []).map((item, index) =>
        createElement(
          Fragment,
          { key: `${own}@${index}` },
          ...kids({ ...scope, item, index }),
        ),
      ),
    );
  }
  if (type === SCENE)
    // A 3D canvas mounts once, when its parts are all there.
    return drawing
      ? sketch(own)
      : createElement(
          Suspense,
          { key: own, fallback: null },
          createElement(ThreeScene, {
            node: node as Parameters<typeof ThreeScene>[0]['node'],
            scope,
          }),
        );
  const component = UI_SDK_PART_NAMES.has(type)
    ? (parts[type] as ComponentType | undefined)
    : isHtmlTag(type) && !blockedTag(type)
      ? type
      : undefined;
  if (!component) return drawing ? sketch(own) : null;
  const element = createElement(
    component,
    toProps(props && typeof props === 'object' ? props : {}, scope),
    ...kids(scope),
  );
  return createElement(
    NodeBoundary,
    { key: own, reset: drawing ? JSON.stringify(props ?? null) : 'done' },
    element,
  );
}

/**
 * What the agent rendered, drawn with the real ui-sdk parts in the page itself, so it takes the
 * page's theme and the agent can read and work its controls like the page's own.
 */
export function PageAgentView({ view: given }: { view: PageView }) {
  // A view being written changes with every token; React draws the latest when it has time.
  const view = useDeferredValue(given);
  const [parts, setParts] = useState<Parts | null>(null);
  useEffect(() => {
    let live = true;
    void loadParts().then((loaded) => live && setParts(loaded));
    return () => {
      live = false;
    };
  }, []);
  const phase = view.phase ?? 'done';
  // A finished view is checked whole before it is drawn. One still being written is drawn as far
  // as it goes, node by node, each checked as it is drawn; so is any view while the ui-sdk parts
  // are loading, with plain HTML drawn and each part's place outlined until they come.
  if (phase === 'done' && checkViewSpec(view).length > 0) return null;
  return (
    <div
      data-page-agent-view
      data-phase={phase}
      aria-busy={phase !== 'done'}
      className="flex flex-col gap-3"
    >
      {drawNode(
        view.root,
        parts ?? {},
        { data: view.toolResults },
        'root',
        phase !== 'done' || !parts,
      )}
    </div>
  );
}
