import type { DataCard, DataRow, Dataset, Filter, Measure } from './schema';

/** One bar, slice or month. */
export interface Bucket {
  key: string;
  value: number;
}

export type CardResult =
  | { kind: 'stat'; value: number; total: number }
  | { kind: 'bars' | 'share'; buckets: Bucket[]; other: number; total: number }
  | { kind: 'trend'; buckets: Bucket[]; total: number }
  | { kind: 'list'; rows: DataRow[]; total: number }
  | { kind: 'missing'; dataset: string };

/** A field's values on one row, as strings: none, one, or (for tags) several. */
export function valuesOf(row: DataRow, field: string): string[] {
  const v = row[field];
  if (v === undefined || v === null || v === '') return [];
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  return [String(v)];
}

export function matches(row: DataRow, filters: readonly Filter[]): boolean {
  return filters.every((f) =>
    valuesOf(row, f.field).some(
      (v) => v.toLowerCase() === f.equals.toLowerCase(),
    ),
  );
}

function measureOf(rows: readonly DataRow[], measure: Measure): number {
  switch (measure.op) {
    case 'count':
      return rows.length;
    case 'distinct':
      return new Set(rows.flatMap((r) => valuesOf(r, measure.field))).size;
    case 'sum':
      return rows.reduce((sum, r) => {
        const n = Number(r[measure.field]);
        return Number.isFinite(n) ? sum + n : sum;
      }, 0);
  }
}

function groupRows(rows: readonly DataRow[], field: string) {
  const groups = new Map<string, DataRow[]>();
  for (const row of rows)
    for (const key of valuesOf(row, field)) {
      const list = groups.get(key);
      if (list) list.push(row);
      else groups.set(key, [row]);
    }
  return groups;
}

/** `2026-08` → `2026-07`, across year ends. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Runs one card's query. Pure: the same rows always draw the same card. */
export function runCard(
  card: DataCard,
  datasets: readonly Dataset[],
): CardResult {
  const dataset = datasets.find((d) => d.id === card.dataset);
  if (!dataset) return { kind: 'missing', dataset: card.dataset };
  const rows = dataset.rows.filter((r) => matches(r, card.filters));

  switch (card.kind) {
    case 'stat':
      return {
        kind: 'stat',
        value: measureOf(rows, card.measure),
        total: rows.length,
      };
    case 'bars':
    case 'share': {
      const ranked = [...groupRows(rows, card.groupBy)]
        .map(([key, list]) => ({ key, value: measureOf(list, card.measure) }))
        .filter((b) => b.value > 0)
        .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
      const buckets = ranked.slice(0, card.limit);
      const other = ranked
        .slice(card.limit)
        .reduce((sum, b) => sum + b.value, 0);
      return { kind: card.kind, buckets, other, total: rows.length };
    }
    case 'trend': {
      const groups = groupRows(rows, card.groupBy);
      const months = [...groups.keys()].filter((k) => MONTH.test(k)).sort();
      const last = months.at(-1);
      if (!last) return { kind: 'trend', buckets: [], total: rows.length };
      const buckets: Bucket[] = [];
      for (let i = card.months - 1; i >= 0; i--) {
        const key = shiftMonth(last, -i);
        const list = groups.get(key) ?? [];
        buckets.push({ key, value: measureOf(list, card.measure) });
      }
      return { kind: 'trend', buckets, total: rows.length };
    }
    case 'list': {
      const sortBy = card.sortBy;
      const sorted = sortBy
        ? [...rows].sort((a, b) => {
            const x = a[sortBy];
            const y = b[sortBy];
            if (typeof x === 'number' && typeof y === 'number') return y - x;
            return String(y ?? '').localeCompare(String(x ?? ''));
          })
        : rows;
      return {
        kind: 'list',
        rows: sorted.slice(0, card.limit),
        total: rows.length,
      };
    }
  }
}

/** Every distinct value of every category field, so a planner can spot them in a request. */
export function valueIndex(
  datasets: readonly Dataset[],
): Map<string, { dataset: string; field: string; value: string }[]> {
  const index = new Map<
    string,
    { dataset: string; field: string; value: string }[]
  >();
  for (const d of datasets)
    for (const f of d.fields) {
      if (f.type !== 'category' && f.type !== 'tags') continue;
      const seen = new Set<string>();
      for (const row of d.rows)
        for (const value of valuesOf(row, f.name)) {
          if (seen.has(value)) continue;
          seen.add(value);
          const key = value.toLowerCase();
          const list = index.get(key) ?? [];
          list.push({ dataset: d.id, field: f.name, value });
          index.set(key, list);
        }
    }
  return index;
}
