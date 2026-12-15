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
  useRef,
  useState,
} from 'react';

import {
  blockedProp,
  blockedTag,
  checkViewSpec,
  isHtmlTag,
  isReference,
  nodeIds,
  replaceNode,
  resolveValue,
  SCENE,
  type Scope,
  UI_SDK_PART_NAMES,
  type ViewNode,
} from '../view/spec';
import type { GenerationStage } from './generation';
import { useRelayout } from './motion';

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
  /** Tool results for nodes swapped in later, by node id: their `$data` reads these. */
  nodeData?: Readonly<Record<string, readonly ToolResult[]>>;
  /** A change to one node that the person has not applied or turned down yet. */
  proposal?: ViewProposal;
  /** The id of a node the agent is rewriting right now. */
  rewriting?: string;
}

/** A `render_patch` waiting for the person: the node it changes and what would go there. */
export interface ViewProposal {
  /** The tool call's id, which the person's answer is kept under. */
  patch: string;
  id: string;
  node: ViewNode;
  toolResults: readonly ToolResult[];
}

/** A node of the view the person picked, by its id, with the name it shows on the page. */
export interface PickedNode {
  id: string;
  name: string;
}

/** How the person changes one part of a view: pick a node, then apply or keep a proposal. */
export interface ViewEdit {
  picked: PickedNode | null;
  pick: (node: PickedNode | null) => void;
  apply: () => void;
  keep: () => void;
  /** Where the generation is; `failed` shows that the last good view still stands. */
  stage?: GenerationStage;
  retry?: () => void;
}

/** The strings around changing one part of a view. */
export interface ViewEditLabels {
  pick: string;
  picking: string;
  cancel: string;
  proposal: string;
  apply: string;
  keep: string;
  rewriting: string;
  failed: string;
  retry: string;
  /** On a part of the view: ask the assistant about it. */
  ask: string;
}

export const VIEW_EDIT_LABELS: Record<'zh' | 'en', ViewEditLabels> = {
  zh: {
    pick: '只改一塊',
    picking: '點一塊要改的地方',
    cancel: '取消',
    proposal: '提案預覽',
    apply: '套用',
    keep: '保留原本的',
    rewriting: '原本的・等候回覆',
    failed: '這次沒有完成，畫面保留上一版。',
    retry: '再試一次',
    ask: '問這塊',
  },
  en: {
    pick: 'Change one part',
    picking: 'Click the part to change',
    cancel: 'Cancel',
    proposal: 'Proposed change',
    apply: 'Apply',
    keep: 'Keep the old one',
    rewriting: 'Current・waiting for the change',
    failed: 'This one did not finish; the last view stands.',
    retry: 'Try again',
    ask: 'Ask about this',
  },
};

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

/** How a node of the view is marked, by id: picked, being rewritten, or a proposed change. */
interface Marks {
  picked?: string;
  rewriting?: string;
  proposal?: string;
  /** Tool results for nodes swapped in after the view was drawn. */
  data?: Readonly<Record<string, readonly ToolResult[]>>;
}

function drawNode(
  node: ViewNode | unknown,
  parts: Parts,
  scope: Scope,
  key: string,
  drawing: boolean,
  marks: Marks = {},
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
  const named = typeof id === 'string' && id ? id : null;
  // A node swapped in later reads the tool results of its own time.
  if (named && marks.data?.[named]) scope = { data: marks.data[named] };
  // A node the model named keeps its key wherever it moves, so a redraw keeps it and its state.
  const own = named ? `#${named}` : key;
  const kids = (inner: Scope) =>
    (Array.isArray(children) ? children : []).map((child, i) =>
      drawNode(child, parts, inner, `${own}.${i}`, drawing, marks),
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
    {
      ...toProps(props && typeof props === 'object' ? props : {}, scope),
      ...(named && {
        'data-view-node': named,
        'data-view-mark':
          named === marks.proposal
            ? 'proposal'
            : named === marks.rewriting
              ? 'rewriting'
              : named === marks.picked
                ? 'picked'
                : undefined,
      }),
    } as Record<string, unknown>,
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
/** The name a picked node shows on the page: its heading or label, else its id. */
function nodeName(element: Element, id: string): string {
  const text =
    element.getAttribute('aria-label') ??
    element.querySelector('h1,h2,h3,h4,h5,h6,caption,legend,figcaption')
      ?.textContent ??
    '';
  return text.trim().slice(0, 40) || id;
}

export function PageAgentView({
  view: given,
  edit,
  labels = VIEW_EDIT_LABELS.en,
}: {
  view: PageView;
  /** Lets the person pick one node to change and answer proposed changes. */
  edit?: ViewEdit;
  labels?: ViewEditLabels;
}) {
  const [picking, setPicking] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useRelayout(frame);
  // The part under the pointer or focus, with an "ask about this" button on its corner.
  const [near, setNear] = useState<{
    id: string;
    name: string;
    top: number;
    right: number;
  } | null>(null);
  const reach = (target: EventTarget | null) => {
    const node =
      target instanceof Element ? target.closest('[data-view-node]') : null;
    const root = frame.current;
    if (!node || !root?.contains(node)) return;
    const box = node.getBoundingClientRect();
    const outer = (wrap.current ?? root).getBoundingClientRect();
    const id = node.getAttribute('data-view-node')!;
    setNear({
      id,
      name: nodeName(node, id),
      top: box.top - outer.top,
      right: outer.right - box.right,
    });
  };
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
  const { proposal } = view;
  // A proposed change is drawn in place of the node it changes; the old one comes back on keep.
  const root =
    (proposal && replaceNode(view.root, proposal.id, proposal.node)) ||
    view.root;
  const pickable =
    Boolean(edit) && phase === 'done' && nodeIds(view.root).length > 0;
  const stage = edit?.stage ?? (phase === 'done' ? 'idle' : phase);
  useEffect(() => {
    if (!picking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPicking(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking]);
  // A finished view is checked whole before it is drawn. One still being written is drawn as far
  // as it goes, node by node, each checked as it is drawn; so is any view while the ui-sdk parts
  // are loading, with plain HTML drawn and each part's place outlined until they come.
  if (phase === 'done' && checkViewSpec({ ...view, root }).length > 0)
    return null;
  const button =
    'border-input hover:bg-accent focus-visible:outline-ring h-7 rounded-md border px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2';
  return (
    <div
      ref={wrap}
      className="relative flex flex-col gap-2"
      onPointerLeave={() => setNear(null)}
    >
      {edit && stage === 'failed' && (
        <div
          role="status"
          data-view-failed
          data-agent-hidden
          className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs"
        >
          <span>{labels.failed}</span>
          {edit.retry && (
            <button type="button" className={button} onClick={edit.retry}>
              {labels.retry}
            </button>
          )}
        </div>
      )}
      {edit && (proposal || pickable) && (
        <div
          data-view-edit
          data-agent-hidden
          role="toolbar"
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          {proposal ? (
            <>
              <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-medium">
                {labels.proposal}
              </span>
              <button
                type="button"
                className={`${button} bg-primary text-primary-foreground border-transparent`}
                onClick={edit.apply}
              >
                {labels.apply}
              </button>
              <button type="button" className={button} onClick={edit.keep}>
                {labels.keep}
              </button>
            </>
          ) : picking ? (
            <>
              <span className="text-muted-foreground">{labels.picking}</span>
              <button
                type="button"
                className={button}
                onClick={() => setPicking(false)}
              >
                {labels.cancel}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={button}
              aria-pressed={Boolean(edit.picked)}
              onClick={() => {
                edit.pick(null);
                setPicking(true);
              }}
            >
              {labels.pick}
            </button>
          )}
          {view.rewriting && (
            <span className="text-muted-foreground">{labels.rewriting}</span>
          )}
        </div>
      )}
      {edit && pickable && near && !picking && (
        <button
          type="button"
          data-view-ask
          data-agent-hidden
          className="bg-primary text-primary-foreground absolute z-10 rounded-full px-2 py-0.5 text-xs shadow-sm"
          style={{ top: near.top, right: near.right }}
          onClick={() => {
            edit.pick({ id: near.id, name: near.name });
            setNear(null);
            document
              .querySelector<HTMLElement>('[data-page-agent-chat] input')
              ?.focus();
          }}
        >
          {labels.ask}
        </button>
      )}
      <div
        ref={frame}
        onPointerOver={(event) => reach(event.target)}
        onFocus={(event) => reach(event.target)}
        data-page-agent-view
        data-phase={phase}
        data-generation={stage}
        data-picking={picking || undefined}
        aria-busy={phase !== 'done' || Boolean(view.rewriting)}
        className="flex flex-col gap-3"
        onClickCapture={(event) => {
          if (!picking || !edit) return;
          const target = (event.target as Element).closest('[data-view-node]');
          if (!target || !frame.current?.contains(target)) return;
          event.preventDefault();
          event.stopPropagation();
          const id = target.getAttribute('data-view-node')!;
          edit.pick({ id, name: nodeName(target, id) });
          setPicking(false);
        }}
      >
        {drawNode(
          root,
          parts ?? {},
          { data: view.toolResults },
          'root',
          phase !== 'done' || !parts,
          {
            picked: edit?.picked?.id,
            rewriting: view.rewriting,
            proposal: proposal?.id,
            data: proposal
              ? { ...view.nodeData, [proposal.id]: proposal.toolResults }
              : view.nodeData,
          },
        )}
      </div>
    </div>
  );
}
