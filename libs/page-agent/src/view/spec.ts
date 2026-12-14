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
 */
export type ViewNode =
  | string
  | number
  | null
  | { $data: string }
  | { $item: string }
  | { $index: true }
  | { type: string; props?: Record<string, unknown>; children?: ViewNode[] };

export interface ViewSpec {
  title: string;
  root: ViewNode;
}

/** Tools whose results are not data for a view: the view itself and the docs. */
export const NOT_VIEW_DATA: ReadonlySet<string> = new Set([
  'render',
  'ui_sdk_docs',
]);

/** Every ui-sdk part, by name. */
export const UI_SDK_PART_NAMES: ReadonlySet<string> = new Set(
  Object.values(UI_SDK_COMPONENTS).flat(),
);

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
  const visit = (node: unknown, path: string) => {
    if (node === null || typeof node === 'string' || typeof node === 'number')
      return;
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
    if (type !== '$each' && !UI_SDK_PART_NAMES.has(type)) {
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
    }
    if (
      type === '$each' &&
      (props as { items?: unknown } | undefined)?.items === undefined
    )
      issues.push(`${path}: $each needs props.items`);
    if (children !== undefined) {
      if (!Array.isArray(children))
        issues.push(`${path}.children: must be an array`);
      else
        children.forEach((child, i) => visit(child, `${path}.children[${i}]`));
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
