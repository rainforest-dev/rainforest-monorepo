import { threeComponentDefinitions } from '@json-render/react-three-fiber/catalog';

import { UI_SDK_COMPONENTS } from './ui-sdk-components.gen';

/**
 * A view the agent builds: a tree of ui-sdk parts and plain HTML or SVG elements.
 *
 * - A node is text, a number, or `{ type, props?, children? }`. `type` is a ui-sdk part
 *   (`Tabs`, `TabsList`, `Meter`, …) or a lowercase HTML or SVG tag (`div`, `table`, `svg`).
 * - Any value can be `{ "$data": "/2/output/items" }`: a JSON pointer into the conversation's
 *   tool results, so the view shows what the tools returned rather than a copy of it.
 * - `{ type: "$each", props: { items }, children: [node] }` repeats its children once per item;
 *   inside, `{ "$item": "/title" }` points into the current item and `{ "$index": true }` is its
 *   position.
 * - `{ type: "Scene", props: { height, camera, background }, children }` is a 3D canvas. Inside it
 *   go the 3D parts of `@json-render/react-three-fiber` (`Box`, `PointLight`, `Float`, …) and
 *   nothing else; those parts go nowhere else.
 */
export type ViewNode =
  | string
  | number
  | null
  | { $data: string }
  | { $item: string }
  | { $index: true }
  | {
      type: string;
      /** Names the node, so a redraw keeps it, and its state, instead of making it again. */
      id?: string;
      props?: Record<string, unknown>;
      children?: ViewNode[];
    };

export interface ViewSpec {
  title: string;
  root: ViewNode;
}

/** Tools whose results are not data for a view: the view itself and the docs. */
export const NOT_VIEW_DATA: ReadonlySet<string> = new Set([
  'render',
  'render_patch',
  'ui_sdk_docs',
]);

/** The ids the model gave nodes of a tree, in order. */
export function nodeIds(root: unknown): string[] {
  const ids: string[] = [];
  const visit = (node: unknown) => {
    if (node === null || typeof node !== 'object' || Array.isArray(node))
      return;
    const { id, children } = node as { id?: unknown; children?: unknown };
    if (typeof id === 'string' && id) ids.push(id);
    if (Array.isArray(children)) children.forEach(visit);
  };
  visit(root);
  return ids;
}

/** The tree with the node of `id` swapped for `node`; `null` when no node has that id. */
export function replaceNode(
  root: ViewNode,
  id: string,
  node: ViewNode,
): ViewNode | null {
  let found = false;
  const visit = (current: unknown): unknown => {
    if (
      current === null ||
      typeof current !== 'object' ||
      Array.isArray(current)
    )
      return current;
    const own = current as { id?: unknown; children?: unknown };
    if (own.id === id) {
      found = true;
      return node;
    }
    if (!Array.isArray(own.children)) return current;
    const children = own.children.map(visit);
    return children.some((child, i) => child !== (own.children as unknown[])[i])
      ? { ...own, children }
      : current;
  };
  const next = visit(root) as ViewNode;
  return found ? next : null;
}

/** Every ui-sdk part, by name. */
export const UI_SDK_PART_NAMES: ReadonlySet<string> = new Set(
  Object.values(UI_SDK_COMPONENTS).flat(),
);

/** The node that opens a 3D canvas. */
export const SCENE = 'Scene';

type ThreeDefinition = {
  description?: string;
  slots?: readonly string[];
  props: {
    shape: Record<
      string,
      { safeParse: (v: unknown) => { success: boolean; error?: unknown } }
    >;
  };
};
const THREE_PARTS = threeComponentDefinitions as unknown as Readonly<
  Record<string, ThreeDefinition>
>;

/** Every 3D part, by name. They draw only inside a `Scene`. */
export const THREE_PART_NAMES: ReadonlySet<string> = new Set(
  Object.keys(THREE_PARTS),
);

/** 3D props that load a file: only from this site, so a view cannot reach out to another one. */
const THREE_FILE_PROPS: Readonly<Record<string, string>> = {
  Model: 'url',
  GaussianSplat: 'src',
  ExtrudedText: 'font',
};

function containsReference(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsReference);
  if (value === null || typeof value !== 'object') return false;
  return (
    isReference(value) || Object.values(value as object).some(containsReference)
  );
}

function firstZodIssue(error: unknown): string {
  const issue = (error as { issues?: { message?: string }[] } | undefined)
    ?.issues?.[0];
  return issue?.message ?? 'invalid value';
}

type PropSchema = ThreeDefinition['props']['shape'][string] & {
  def?: { type?: string };
  unwrap?: () => PropSchema;
  partial?: () => { nullable: () => PropSchema };
};

/**
 * The catalog marks every field of an object prop (like `material`) nullable but not optional,
 * so `{ color }` alone would fail. A view may leave any of them out.
 */
function lenient(schema: PropSchema): PropSchema {
  const inner =
    schema.def?.type === 'nullable' && schema.unwrap ? schema.unwrap() : schema;
  return inner.partial ? inner.partial().nullable() : schema;
}

/** Problems with one 3D part's props, checked against its own schema. */
function threePropIssues(
  type: string,
  props: Record<string, unknown>,
  path: string,
): string[] {
  const shape = THREE_PARTS[type]?.props.shape ?? {};
  const issues: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    const schema = shape[name];
    if (!schema) {
      issues.push(
        `${path}.props.${name}: ${type} has no such prop; it takes ${Object.keys(shape).join(', ')}`,
      );
      continue;
    }
    if (THREE_FILE_PROPS[type] === name) {
      if (typeof value !== 'string' || !/^\/(?!\/)/.test(value))
        issues.push(
          `${path}.props.${name}: a file from this site only, as a path starting with /`,
        );
      continue;
    }
    if (containsReference(value)) continue;
    const result = lenient(schema).safeParse(value);
    if (!result.success)
      issues.push(`${path}.props.${name}: ${firstZodIssue(result.error)}`);
  }
  return issues;
}

/**
 * Elements a view may not create: they would run code, load another page, or restyle the whole
 * site. Everything else HTML and SVG offer is there.
 */
const BLOCKED_TAGS = new Set([
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'style',
  'form',
  'foreignobject',
]);

const BLOCKED_PROPS = new Set(['dangerouslySetInnerHTML', 'ref', 'key']);

/** Whether a view may not create an element of this tag. */
export const blockedTag = (type: string): boolean =>
  BLOCKED_TAGS.has(type.toLowerCase());
const URL_PROPS = new Set([
  'href',
  'src',
  'xlinkHref',
  'action',
  'formAction',
  'poster',
]);

/** Why a prop cannot be passed on, or `undefined` when it can. */
export function blockedProp(name: string, value: unknown): string | undefined {
  if (BLOCKED_PROPS.has(name)) return `${name} is not allowed`;
  if (/^on[A-Z]/.test(name)) return `${name}: a view carries no event handlers`;
  if (
    URL_PROPS.has(name) &&
    typeof value === 'string' &&
    /^\s*(javascript|vbscript|data:text\/html)/i.test(value)
  )
    return `${name}: this kind of URL is not allowed`;
  return undefined;
}

export function isHtmlTag(type: string): boolean {
  return /^[a-z][a-z0-9-]*$/i.test(type) && type === type.toLowerCase();
}

/** `{ $data }`, `{ $item }` or `{ $index: true }`: a node or value that stands for data. */
export function isReference(value: object): boolean {
  return '$data' in value || '$item' in value || '$index' in value;
}

/** Problems in a view, each with where it is. Empty when the page can draw it. */
export function checkViewSpec(spec: unknown): string[] {
  const issues: string[] = [];
  const root = (spec as { root?: unknown } | null)?.root;
  if (root === undefined) return ['spec needs a root node'];
  const visit = (node: unknown, path: string, inScene = false) => {
    if (node === null || typeof node === 'string' || typeof node === 'number') {
      if (inScene && node !== null)
        issues.push(
          `${path}: text cannot go inside a Scene; use Text3D or HtmlLabel`,
        );
      return;
    }
    if (typeof node !== 'object' || Array.isArray(node)) {
      issues.push(
        `${path}: a node is text, a number or { type, props, children }`,
      );
      return;
    }
    if (isReference(node)) return;
    const { type, props, children } = node as {
      type?: unknown;
      props?: unknown;
      children?: unknown;
    };
    if (typeof type !== 'string') {
      issues.push(`${path}: type is required`);
      return;
    }
    const three = THREE_PART_NAMES.has(type);
    if (type === SCENE) {
      if (inScene) issues.push(`${path}: a Scene cannot hold another Scene`);
    } else if (inScene) {
      if (type !== '$each' && !three)
        issues.push(
          `${path}: ${type} cannot go inside a Scene; only 3D parts can (${[...THREE_PART_NAMES].join(', ')})`,
        );
    } else if (three) {
      issues.push(`${path}: ${type} is a 3D part; put it inside a Scene`);
    } else if (type !== '$each' && !UI_SDK_PART_NAMES.has(type)) {
      if (!isHtmlTag(type))
        issues.push(
          `${path}: ${type} is not a ui-sdk part; call ui_sdk_docs for a component's parts`,
        );
      else if (BLOCKED_TAGS.has(type.toLowerCase()))
        issues.push(`${path}: <${type}> is not allowed in a view`);
    }
    if (props !== undefined) {
      if (typeof props !== 'object' || props === null || Array.isArray(props))
        issues.push(`${path}.props: must be an object`);
      else
        for (const [name, value] of Object.entries(props)) {
          const why = blockedProp(name, value);
          if (why) issues.push(`${path}.props.${why}`);
        }
      if (inScene && three && typeof props === 'object' && props !== null)
        issues.push(
          ...threePropIssues(type, props as Record<string, unknown>, path),
        );
    }
    if (
      inScene &&
      three &&
      !THREE_PARTS[type]?.slots &&
      Array.isArray(children) &&
      children.length > 0
    )
      issues.push(`${path}: ${type} holds no children`);
    if (
      type === '$each' &&
      (props as { items?: unknown } | undefined)?.items === undefined
    )
      issues.push(`${path}: $each needs props.items`);
    if (children !== undefined) {
      if (!Array.isArray(children))
        issues.push(`${path}.children: must be an array`);
      else
        children.forEach((child, i) =>
          visit(child, `${path}.children[${i}]`, inScene || type === SCENE),
        );
    }
  };
  visit(root, 'root');
  return issues;
}

/**
 * Reads a JSON pointer (`/a/0/b`) out of a value; `undefined` where it leads nowhere. A negative
 * index counts from the end of an array.
 */
export function pointer(value: unknown, path: string): unknown {
  if (path === '' || path === '/') return value;
  let current = value;
  for (const raw of path.replace(/^\//, '').split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (current === null || typeof current !== 'object') return undefined;
    // "-1" is the last item of an array, "-2" the one before it.
    current =
      Array.isArray(current) && /^-\d+$/.test(key)
        ? current.at(Number(key))
        : (current as Record<string, unknown>)[key];
  }
  return current;
}

export interface Scope {
  data: unknown;
  item?: unknown;
  index?: number;
}

/** A prop value with its `$data`, `$item` and `$index` references filled in. */
export function resolveValue(value: unknown, scope: Scope): unknown {
  if (Array.isArray(value)) return value.map((v) => resolveValue(v, scope));
  if (value === null || typeof value !== 'object') return value;
  const ref = value as Record<string, unknown>;
  if (typeof ref['$data'] === 'string')
    return pointer(scope.data, ref['$data']);
  if (typeof ref['$item'] === 'string')
    return pointer(scope.item, ref['$item']);
  if (ref['$index'] === true) return scope.index;
  return Object.fromEntries(
    Object.entries(ref).map(([k, v]) => [k, resolveValue(v, scope)]),
  );
}

/** The render tool's guide to its parts, one module a line. */
export function uiSdkGuide(): string {
  return Object.entries(UI_SDK_COMPONENTS)
    .map(([module, parts]) => `${module}: ${parts.join(', ')}`)
    .join('\n');
}

/** The render tool's guide to 3D: one part a line, with what it is and the props it takes. */
export function threeGuide(): string {
  return Object.entries(THREE_PARTS)
    .map(
      ([name, def]) =>
        `${name}${def.slots ? ' (holds children)' : ''}: ${def.description ?? ''} Props: ${Object.keys(def.props.shape).join(', ')}`,
    )
    .join('\n');
}
