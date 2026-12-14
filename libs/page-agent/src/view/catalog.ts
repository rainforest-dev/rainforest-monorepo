import { defineCatalog, type Spec, validateSpec } from '@json-render/core';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';

/** The most elements one generated view may hold. */
export const VIEW_MAX_ELEMENTS = 80;

/** A link a generated view may carry: a path on this site, or an https address. */
const href = z
  .string()
  .max(500)
  .refine((value) => /^\/(?!\/)/.test(value) || /^https:\/\//.test(value), {
    message: 'href must start with "/" (a path on this site) or "https://"',
  });

const short = z.string().max(200);
const gap = z.enum(['sm', 'md', 'lg']).optional();

/**
 * What a generated view can be built from. The names follow A2UI's standard catalog where it
 * has one (Text, Column, Row, Card, List, Divider); the rest are this site's data displays.
 * A view only shows things: it carries no actions, and its only state is which tab is open.
 */
export const VIEW_COMPONENTS = {
  Column: {
    description: 'Stacks its children vertically.',
    props: z.object({ gap }),
    slots: ['default'],
  },
  Row: {
    description:
      'Lays its children out side by side, wrapping on a narrow screen.',
    props: z.object({ gap }),
    slots: ['default'],
  },
  Grid: {
    description: 'Equal columns of its children, for cards or stats.',
    props: z.object({ columns: z.number().int().min(2).max(4) }),
    slots: ['default'],
  },
  Card: {
    description: 'A bordered box around its children, with an optional title.',
    props: z.object({ title: short.optional() }),
    slots: ['default'],
  },
  Text: {
    description:
      'A heading (h1, h2, h3), a paragraph (body) or a small note (caption).',
    props: z.object({
      text: z.string().max(2000),
      usageHint: z.enum(['h1', 'h2', 'h3', 'body', 'caption']).optional(),
    }),
  },
  Stat: {
    description:
      'One number with its label, and an optional short note under it.',
    props: z.object({ label: short, value: short, hint: short.optional() }),
  },
  Badge: {
    description: 'A short status word.',
    props: z.object({
      text: z.string().max(40),
      tone: z.enum(['neutral', 'success', 'warning', 'info']).optional(),
    }),
  },
  Table: {
    description:
      'Rows of text under column headings. Every row has one cell per column.',
    props: z.object({
      columns: z.array(short).min(1).max(8),
      rows: z.array(z.array(z.string().max(300)).max(8)).max(50),
    }),
  },
  BarChart: {
    description: 'Horizontal bars comparing a few numbers.',
    props: z.object({
      title: short.optional(),
      bars: z
        .array(z.object({ label: short, value: z.number().min(0) }))
        .min(1)
        .max(24),
    }),
  },
  List: {
    description:
      'Items with a title, an optional detail line and an optional link.',
    props: z.object({
      items: z
        .array(
          z.object({
            title: short,
            detail: z.string().max(400).optional(),
            href: href.optional(),
          }),
        )
        .max(50),
    }),
  },
  Link: {
    description: 'A link to a page.',
    props: z.object({ text: short, href }),
  },
  Divider: {
    description: 'A thin line between sections.',
    props: z.object({}),
  },
  Timeline: {
    description:
      'Events in order, each with a title, when it happened and an optional detail line.',
    props: z.object({
      items: z
        .array(
          z.object({
            title: short,
            period: z.string().max(60),
            detail: z.string().max(400).optional(),
          }),
        )
        .min(1)
        .max(20),
    }),
  },
  Tabs: {
    description:
      'Switches between its children: one tab name per child, the first name for the first child.',
    props: z.object({
      label: short,
      tabs: z.array(z.string().max(40)).min(2).max(6),
    }),
    slots: ['default'],
  },
};

export type ViewComponentName = keyof typeof VIEW_COMPONENTS;
const NAMES = Object.keys(VIEW_COMPONENTS) as ViewComponentName[];

export const viewCatalog = defineCatalog(schema, {
  components: VIEW_COMPONENTS,
  actions: {},
});

/** A generated view: a title for its heading and a json-render spec from the catalog. */
export interface PageView {
  title: string;
  spec: Spec;
}

/** What the `show_view` tool takes. Loose on props here; `checkView` holds each to its component. */
export const viewInput = z.object({
  title: z.string().min(1).max(120),
  spec: z.object({
    root: z.string(),
    elements: z.record(
      z.string(),
      z.object({
        type: z.enum(NAMES),
        props: z.record(z.string(), z.unknown()),
        children: z.array(z.string()).optional(),
      }),
    ),
  }),
});

/** The catalog as the model reads it: one line per component with its props. */
export function viewComponentGuide(): string {
  return NAMES.map((name) => {
    const { description, props } = VIEW_COMPONENTS[name];
    const slots = 'slots' in VIEW_COMPONENTS[name] ? ' Takes children.' : '';
    return `- ${name}: ${description}${slots} props: ${JSON.stringify(z.toJSONSchema(props).properties ?? {})}`;
  }).join('\n');
}

export type ViewCheck =
  { ok: true; view: PageView } | { ok: false; issues: string[] };

/**
 * Holds a model's view to the catalog: known components, each one's own props, children that
 * exist, a size cap. The issues go back to the model, which is how a wrong view gets repaired.
 */
export function checkView(input: unknown): ViewCheck {
  const parsed = viewInput.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      issues: parsed.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    };
  const { title } = parsed.data;
  const elements = Object.fromEntries(
    Object.entries(parsed.data.spec.elements).map(([id, element]) => [
      id,
      { ...element, children: element.children ?? [] },
    ]),
  );
  const spec = { root: parsed.data.spec.root, elements } as Spec;
  const issues: string[] = [];
  const ids = Object.keys(elements);
  if (ids.length > VIEW_MAX_ELEMENTS)
    issues.push(`a view holds at most ${VIEW_MAX_ELEMENTS} elements`);
  for (const issue of validateSpec(spec).issues)
    if (issue.severity === 'error') issues.push(issue.message);
  for (const id of ids) {
    const element = elements[id];
    const definition = VIEW_COMPONENTS[element.type];
    const props = definition.props.safeParse(element.props);
    if (!props.success)
      for (const issue of props.error.issues)
        issues.push(
          `elements.${id}.props.${issue.path.join('.')}: ${issue.message}`,
        );
    if (!('slots' in definition) && element.children.length > 0)
      issues.push(`elements.${id}: ${element.type} takes no children`);
    if (
      element.type === 'Tabs' &&
      (element.props as { tabs?: unknown[] }).tabs?.length !==
        element.children.length
    )
      issues.push(`elements.${id}: Tabs needs one tab name per child`);
    if (element.type === 'Table') {
      const table = element.props as {
        columns?: unknown[];
        rows?: unknown[][];
      };
      if (table.rows?.some((row) => row.length !== table.columns?.length))
        issues.push(`elements.${id}: every row needs one cell per column`);
    }
  }
  // A view is a tree: an element that is its own ancestor, or sits in two places, would have
  // the renderer recurse without end or draw it twice.
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) {
      issues.push(`elements.${id}: appears more than once in the tree`);
      return;
    }
    seen.add(id);
    for (const child of elements[id]?.children ?? []) walk(child);
  };
  if (elements[spec.root]) walk(spec.root);
  if (issues.length > 0) return { ok: false, issues };
  const catalog = viewCatalog.validate(spec);
  if (!catalog.success)
    return { ok: false, issues: [String(catalog.error?.message)] };
  return { ok: true, view: { title, spec } };
}
