import { validateSpec } from '@json-render/core';
import { z } from 'zod';

import {
  isSafeHref,
  type RenderViewInput,
  viewCatalog,
  type ViewSpec,
} from './catalog';

type ComponentName = keyof typeof viewCatalog.data.components;

const componentNames = Object.keys(viewCatalog.data.components) as [
  ComponentName,
  ...ComponentName[],
];

const MAX_ELEMENTS = 80;

export const viewInput = z.object({
  title: z.string().min(1).describe('A short title for the view'),
  root: z.string().describe('The key of the outermost element'),
  elements: z
    .record(
      z.string(),
      z.object({
        type: z.enum(componentNames),
        props: z.record(z.string(), z.unknown()),
        children: z.array(z.string()).optional(),
      }),
    )
    .describe('Every element of the view by key; children list child keys'),
});

/** Each component with its description and props, for a model's instructions. */
export function propsGuide(): string {
  return Object.entries(viewCatalog.data.components)
    .map(([name, def]) => {
      const schema = z.toJSONSchema(def.props) as {
        properties?: Record<string, unknown>;
      };
      const props = JSON.stringify(schema.properties ?? {});
      const slots = 'slots' in def ? ' Takes children.' : '';
      return `- ${name}: ${def.description}.${slots} props: ${props}`;
    })
    .join('\n');
}

function hrefIssues(spec: ViewSpec): string[] {
  const issues: string[] = [];
  const check = (key: string, value: unknown) => {
    if (typeof value === 'string' && !isSafeHref(value))
      issues.push(`${key}: href "${value}" must start with / or https://`);
  };
  for (const [key, element] of Object.entries(spec.elements)) {
    const props = element.props as Record<string, unknown>;
    check(key, props['href']);
    if (Array.isArray(props['items']))
      for (const item of props['items'])
        if (item && typeof item === 'object')
          check(key, (item as { href?: unknown }).href);
  }
  return issues;
}

export type RenderViewResult =
  { ok: true; shown: string } | { ok: false; issues: string[] };

type ReadView =
  { ok: true; view: RenderViewInput } | { ok: false; issues: string[] };

const zodIssues = (issues: readonly z.core.$ZodIssue[]) =>
  issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);

/** Reads a view the model wrote, checked against the catalog, the tree and the link rules. */
export function readView(input: unknown): ReadView {
  const parsed = viewInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, issues: zodIssues(parsed.error.issues) };
  const { title, root, elements } = parsed.data;
  if (Object.keys(elements).length > MAX_ELEMENTS)
    return {
      ok: false,
      issues: [`a view has at most ${MAX_ELEMENTS} elements`],
    };
  const spec = {
    root,
    elements: Object.fromEntries(
      Object.entries(elements).map(([key, { type, props, children }]) => [
        key,
        { type, props, children: children ?? [] },
      ]),
    ),
  };
  const checked = viewCatalog.validate(spec);
  if (!checked.success)
    return { ok: false, issues: zodIssues(checked.error?.issues ?? []) };
  const issues = [
    ...validateSpec(spec)
      .issues.filter((issue) => issue.severity === 'error')
      .map((issue) =>
        issue.elementKey
          ? `${issue.elementKey}: ${issue.message}`
          : issue.message,
      ),
    ...hrefIssues(spec as ViewSpec),
  ];
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, view: { title, spec: spec as ViewSpec } };
}

/** What the model hears back from a `render_view` call. */
export function checkView(input: unknown): RenderViewResult {
  const read = readView(input);
  return read.ok ? { ok: true, shown: read.view.title } : read;
}
