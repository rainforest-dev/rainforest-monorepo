import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';

const href = z
  .string()
  .describe(
    'A path on this site starting with /, or an https:// URL taken from a tool result',
  );

const listItem = z.object({
  title: z.string(),
  subtitle: z.string().nullable(),
  meta: z
    .string()
    .nullable()
    .describe('A short note, such as a date or a count'),
  href: href.nullable(),
});

const timelineItem = z.object({
  title: z.string(),
  period: z.string().describe('For example "2021 – 2024"'),
  subtitle: z.string().nullable(),
  description: z.string().nullable(),
});

/**
 * The components a generated view may use. Each is drawn by the app's own renderer with the
 * site's theme, so a view can only show data, links and tabs: no scripts, styles or forms.
 */
export const viewCatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        direction: z.enum(['vertical', 'horizontal']).nullable(),
        gap: z.enum(['sm', 'md', 'lg']).nullable(),
      }),
      slots: ['default'],
      description:
        'Lays its children out in a column (default) or a wrapping row',
    },
    Grid: {
      props: z.object({ columns: z.number().int().min(1).max(4) }),
      slots: ['default'],
      description:
        'Lays its children out in equal columns, one column on a narrow screen',
    },
    Card: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ['default'],
      description: 'A bordered panel that groups related content',
    },
    Heading: {
      props: z.object({
        text: z.string(),
        level: z.enum(['2', '3']).nullable(),
      }),
      description: 'A section heading',
    },
    Text: {
      props: z.object({
        text: z.string(),
        tone: z.enum(['default', 'muted']).nullable(),
      }),
      description: 'A paragraph of plain text',
    },
    Stat: {
      props: z.object({
        label: z.string(),
        value: z.string(),
        hint: z.string().nullable(),
      }),
      description:
        'One figure with its label, such as "Years of experience: 8"',
    },
    Badges: {
      props: z.object({ items: z.array(z.string()).min(1).max(30) }),
      description: 'A row of short tags, such as technologies',
    },
    List: {
      props: z.object({ items: z.array(listItem).min(1).max(30) }),
      description: 'A list of items, each optionally linked',
    },
    Timeline: {
      props: z.object({ items: z.array(timelineItem).min(1).max(20) }),
      description: 'Events in order, such as roles or education',
    },
    Bars: {
      props: z.object({
        title: z.string().nullable(),
        items: z
          .array(z.object({ label: z.string(), value: z.number().min(0) }))
          .min(1)
          .max(20),
      }),
      description: 'A horizontal bar chart comparing a few numbers',
    },
    Table: {
      props: z.object({
        caption: z.string(),
        columns: z.array(z.string()).min(1).max(6),
        rows: z.array(z.array(z.string())).max(40),
      }),
      description: 'A table of text cells; each row has one cell per column',
    },
    Link: {
      props: z.object({ label: z.string(), href }),
      description:
        'A link to a page on this site or to a URL from a tool result',
    },
    Tabs: {
      props: z.object({
        label: z.string().describe('What the tabs switch between'),
        tabs: z.array(z.string()).min(2).max(6),
      }),
      slots: ['default'],
      description:
        'Switches between its children: the first child is the first tab, and so on',
    },
  },
  actions: {},
});

export type ViewCatalog = typeof viewCatalog;
export type ViewSpec = ViewCatalog['_specType'];

/** The name of the tool a model calls to show a view. */
export const RENDER_VIEW = 'render_view';

export interface RenderViewInput {
  title: string;
  spec: ViewSpec;
}

/** Whether an href is one a generated view may link to. */
export function isSafeHref(value: string): boolean {
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
