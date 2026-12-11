import { z } from 'zod';

/**
 * The board contract. A model, a rule parser and a person all edit a board through the same
 * operations (./ops), and every result is checked against these schemas before anyone sees it,
 * so a planner can only ever propose a board the renderer knows how to draw.
 */

/** How a field's values are read: one label, several labels, a `YYYY-MM` month, a number, prose. */
export const FIELD_TYPES = [
  'category',
  'tags',
  'month',
  'number',
  'text',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldSpec {
  name: string;
  label: string;
  type: FieldType;
  /** Other words a request may use for this field, in any language: `author`, `作者`. */
  aliases?: string[];
}

export interface DatasetSpec {
  id: string;
  label: string;
  /** What one row is, singular and plural: `item` / `items`. */
  noun: { one: string; other: string };
  fields: FieldSpec[];
  /** Other words a request may use for the whole dataset. */
  aliases?: string[];
  /**
   * What “how many” means when a request does not say. Rows that are already counts (one row
   * per day and source, say) set `{ op: 'sum', field: 'events' }`; the default is one per row.
   */
  defaultMeasure?: { op: 'count' } | { op: 'sum'; field: string };
}

export type DataRow = Record<string, unknown> & {
  /** A same-origin link to the row's own page, when it has one. */
  href?: string;
};

export interface Dataset extends DatasetSpec {
  rows: DataRow[];
}

const id = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'ids are lowercase words joined by -');

const fieldName = z.string().min(1).max(40);

/** Keeps rows whose field holds the value (or, for tags, includes it). */
export const filterSchema = z.object({
  field: fieldName,
  equals: z.string().min(1).max(80),
});
export type Filter = z.infer<typeof filterSchema>;

export const measureSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('count') }),
  z.object({ op: z.literal('distinct'), field: fieldName }),
  z.object({ op: z.literal('sum'), field: fieldName }),
]);
export type Measure = z.infer<typeof measureSchema>;

export const CARD_WIDTHS = ['quarter', 'third', 'half', 'full'] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

const base = {
  id,
  title: z.string().min(1).max(80),
  width: z.enum(CARD_WIDTHS),
};

const source = {
  dataset: id,
  filters: z.array(filterSchema).max(4).default([]),
};

/** One number: how many rows, how many distinct values, or a total. */
export const statCardSchema = z.object({
  ...base,
  kind: z.literal('stat'),
  ...source,
  measure: measureSchema,
});

/** A ranking: the measure for each value of a category, longest bar first. */
export const barsCardSchema = z.object({
  ...base,
  kind: z.literal('bars'),
  ...source,
  groupBy: fieldName,
  measure: measureSchema,
  limit: z.number().int().min(1).max(20).default(8),
});

/** The measure for each month, oldest first, gaps filled with zero. */
export const trendCardSchema = z.object({
  ...base,
  kind: z.literal('trend'),
  ...source,
  groupBy: fieldName,
  measure: measureSchema,
  /** How many of the latest months to show. */
  months: z.number().int().min(2).max(36).default(12),
});

/** How a whole splits across one category, as one 100% bar. */
export const shareCardSchema = z.object({
  ...base,
  kind: z.literal('share'),
  ...source,
  groupBy: fieldName,
  measure: measureSchema,
  limit: z.number().int().min(2).max(8).default(5),
});

/** The rows themselves, newest or largest first. */
export const listCardSchema = z.object({
  ...base,
  kind: z.literal('list'),
  ...source,
  columns: z.array(fieldName).min(1).max(4),
  sortBy: fieldName.optional(),
  limit: z.number().int().min(1).max(25).default(6),
});

/** Words the owner (or the planner) put on the board. */
export const noteCardSchema = z.object({
  ...base,
  kind: z.literal('note'),
  text: z.string().min(1).max(600),
});

export const cardSchema = z.discriminatedUnion('kind', [
  statCardSchema,
  barsCardSchema,
  trendCardSchema,
  shareCardSchema,
  listCardSchema,
  noteCardSchema,
]);
export type Card = z.infer<typeof cardSchema>;
export type CardKind = Card['kind'];
export type DataCard = Exclude<Card, { kind: 'note' }>;
export const CARD_KINDS = cardSchema.options.map(
  (o) => o.shape.kind.value,
) as CardKind[];

export const boardSchema = z.object({
  version: z.literal(1),
  title: z.string().min(1).max(80),
  cards: z.array(cardSchema).max(24),
});
export type Board = z.infer<typeof boardSchema>;

export function isDataCard(card: Card): card is DataCard {
  return card.kind !== 'note';
}
