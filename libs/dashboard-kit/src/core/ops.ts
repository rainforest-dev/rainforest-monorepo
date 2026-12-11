import { z } from 'zod';

import {
  type Board,
  boardSchema,
  type Card,
  cardSchema,
  type DatasetSpec,
  type FieldType,
  isDataCard,
} from './schema';

/**
 * Every change to a board is one of these. A proposal is a list of them, applied all together
 * or not at all, so a preview shows exactly what Apply will do.
 */
export const opSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add'),
    card: cardSchema,
    /** The card to place it after; first when null, last when left out. */
    after: z.string().nullable().optional(),
  }),
  z.object({ op: z.literal('replace'), id: z.string(), card: cardSchema }),
  z.object({ op: z.literal('remove'), id: z.string() }),
  z.object({
    op: z.literal('move'),
    id: z.string(),
    after: z.string().nullable(),
  }),
  z.object({ op: z.literal('retitle'), title: z.string().min(1).max(80) }),
]);
export type BoardOp = z.infer<typeof opSchema>;

export const proposalSchema = z.object({
  /** One sentence on what the change does, shown above the preview. */
  summary: z.string().min(1).max(240),
  ops: z.array(opSchema).max(12),
});
export type ProposalBody = z.infer<typeof proposalSchema>;

export type ApplyResult =
  { ok: true; board: Board } | { ok: false; error: string };

function insertAfter(cards: Card[], card: Card, after: string | null) {
  if (after === null) return [card, ...cards];
  const index = cards.findIndex((c) => c.id === after);
  if (index < 0) return null;
  return [...cards.slice(0, index + 1), card, ...cards.slice(index + 1)];
}

/** Applies every op or none. The result is checked against the schema and the datasets. */
export function applyOps(
  board: Board,
  ops: readonly BoardOp[],
  datasets: readonly DatasetSpec[],
): ApplyResult {
  let cards = [...board.cards];
  let title = board.title;
  const has = (id: string) => cards.some((c) => c.id === id);

  for (const op of ops) {
    switch (op.op) {
      case 'add': {
        if (has(op.card.id))
          return { ok: false, error: `A card called ${op.card.id} exists` };
        const next =
          op.after === undefined
            ? [...cards, op.card]
            : insertAfter(cards, op.card, op.after);
        if (!next)
          return { ok: false, error: `No card ${op.after} to add after` };
        cards = next;
        break;
      }
      case 'replace': {
        if (!has(op.id)) return { ok: false, error: `No card ${op.id}` };
        if (op.card.id !== op.id && has(op.card.id))
          return { ok: false, error: `A card called ${op.card.id} exists` };
        cards = cards.map((c) => (c.id === op.id ? op.card : c));
        break;
      }
      case 'remove': {
        if (!has(op.id)) return { ok: false, error: `No card ${op.id}` };
        cards = cards.filter((c) => c.id !== op.id);
        break;
      }
      case 'move': {
        const card = cards.find((c) => c.id === op.id);
        if (!card) return { ok: false, error: `No card ${op.id}` };
        if (op.after === op.id) break;
        const next = insertAfter(
          cards.filter((c) => c.id !== op.id),
          card,
          op.after,
        );
        if (!next)
          return { ok: false, error: `No card ${op.after} to move after` };
        cards = next;
        break;
      }
      case 'retitle':
        title = op.title;
        break;
    }
  }

  const parsed = boardSchema.safeParse({ version: 1, title, cards });
  if (!parsed.success)
    return { ok: false, error: z.prettifyError(parsed.error) };
  const problem = checkBoard(parsed.data, datasets);
  return problem
    ? { ok: false, error: problem }
    : { ok: true, board: parsed.data };
}

const GROUPABLE: Record<'bars' | 'share' | 'trend', FieldType[]> = {
  bars: ['category', 'tags'],
  share: ['category', 'tags'],
  trend: ['month'],
};

/**
 * What the schema cannot see: that every dataset and field a card names exists, and that each
 * is the kind of field the card can draw. Returns the first problem, or null.
 */
export function checkBoard(
  board: Board,
  datasets: readonly DatasetSpec[],
): string | null {
  for (const card of board.cards) {
    if (!isDataCard(card)) continue;
    const dataset = datasets.find((d) => d.id === card.dataset);
    if (!dataset) return `${card.id}: no dataset ${card.dataset}`;
    const field = (name: string) => dataset.fields.find((f) => f.name === name);
    const need = (name: string, types?: FieldType[]) => {
      const f = field(name);
      if (!f) return `${card.id}: ${dataset.id} has no field ${name}`;
      if (types && !types.includes(f.type))
        return `${card.id}: ${name} is a ${f.type} field, not ${types.join(' or ')}`;
      return null;
    };
    const problems = [
      ...card.filters.map((f) => need(f.field)),
      'measure' in card && card.measure.op === 'distinct'
        ? need(card.measure.field)
        : null,
      'measure' in card && card.measure.op === 'sum'
        ? need(card.measure.field, ['number'])
        : null,
      card.kind === 'bars' || card.kind === 'share' || card.kind === 'trend'
        ? need(card.groupBy, GROUPABLE[card.kind])
        : null,
      ...(card.kind === 'list' ? card.columns.map((c) => need(c)) : []),
      card.kind === 'list' && card.sortBy ? need(card.sortBy) : null,
    ];
    const first = problems.find(Boolean);
    if (first) return first;
  }
  return null;
}

/** How a proposal changes each card, for the preview. */
export type CardChange = 'added' | 'changed' | 'moved' | 'removed';

export interface BoardDiff {
  /** The proposed cards, with the removed ones put back where they were so they can be shown. */
  cards: { card: Card; change?: CardChange }[];
  titleChanged: boolean;
}

/** JSON with object keys sorted, so a card parsed by the schema equals the one written by hand. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
        )
      : v,
  );
}

/** The ids that keep their relative order: the longest common subsequence of two orders. */
function inPlace(a: readonly string[], b: readonly string[]): Set<string> {
  const len = a.map(() => b.map(() => 0));
  const at = (i: number, j: number) => len[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      len[i]![j] =
        a[i] === b[j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
  const keep = new Set<string>();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      keep.add(a[i]!);
      i++;
      j++;
    } else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  }
  return keep;
}

export function diffBoards(before: Board, after: Board): BoardDiff {
  const old = new Map(before.cards.map((c, i) => [c.id, { card: c, i }]));
  const kept = after.cards.filter((c) => old.has(c.id)).map((c) => c.id);
  const keptBefore = before.cards
    .filter((c) => kept.includes(c.id))
    .map((c) => c.id);
  // Only the cards that left the common order moved; the ones they passed did not.
  const stayed = inPlace(keptBefore, kept);

  const cards: BoardDiff['cards'] = after.cards.map((card) => {
    const prev = old.get(card.id);
    if (!prev) return { card, change: 'added' };
    if (stable(prev.card) !== stable(card)) return { card, change: 'changed' };
    if (!stayed.has(card.id)) return { card, change: 'moved' };
    return { card };
  });

  const newIds = new Set(after.cards.map((c) => c.id));
  before.cards.forEach((card, i) => {
    if (newIds.has(card.id)) return;
    // Show a removed card after the card that preceded it, so it reads in place.
    const prevId = before.cards[i - 1]?.id;
    const at = prevId ? cards.findIndex((c) => c.card.id === prevId) + 1 : 0;
    cards.splice(at, 0, { card, change: 'removed' });
  });

  return { cards, titleChanged: before.title !== after.title };
}

/** A card id not on the board yet, built from a hint such as the card's title. */
export function freshId(board: Board, hint: string): string {
  const stem =
    // Split into words rather than trim dashes with a regex, which backtracks on long runs.
    hint
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .join('-')
      .slice(0, 30)
      .replace(/-$/, '') || 'card';
  const taken = new Set(board.cards.map((c) => c.id));
  if (!taken.has(stem)) return stem;
  for (let n = 2; ; n++) if (!taken.has(`${stem}-${n}`)) return `${stem}-${n}`;
}
