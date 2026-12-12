import type { Board, DataRow, Dataset } from '@rainforest-dev/dashboard-kit';

export const DESK_ALL = 'all';
export const DESK_GROUPS = ['collection', 'creator', 'topic', 'month'] as const;
export type DeskGroup = (typeof DESK_GROUPS)[number];
export const DESK_VIEWS = ['chart', 'list'] as const;
export type DeskView = (typeof DESK_VIEWS)[number];

/** What the desk's four controls hold. A person and the page agent change the same state. */
export interface DeskState {
  /** A collection's label, or `DESK_ALL`. */
  collection: string;
  search: string;
  groupBy: DeskGroup;
  view: DeskView;
}

export const DESK_INITIAL: DeskState = {
  collection: DESK_ALL,
  search: '',
  groupBy: 'collection',
  view: 'chart',
};

/** How many rows the list view draws; the rest are counted, not rendered. */
export const DESK_LIST_LIMIT = 20;

export const isDeskGroup = (value: unknown): value is DeskGroup =>
  DESK_GROUPS.includes(value as DeskGroup);
export const isDeskView = (value: unknown): value is DeskView =>
  DESK_VIEWS.includes(value as DeskView);

/** The collections that have at least one row, in the order they first appear. */
export function deskCollections(dataset: Dataset): string[] {
  return [
    ...new Set(
      dataset.rows
        .map((row) => row['collection'])
        .filter((c): c is string => typeof c === 'string'),
    ),
  ];
}

const fold = (text: string) => text.normalize('NFKC').toLowerCase();

/** The rows the controls leave: one collection or all, and titles that hold every search word. */
export function deskRows(
  dataset: Dataset,
  { collection, search }: Pick<DeskState, 'collection' | 'search'>,
): DataRow[] {
  const words = fold(search).split(/\s+/).filter(Boolean);
  return dataset.rows.filter((row) => {
    if (collection !== DESK_ALL && row['collection'] !== collection)
      return false;
    const title = fold(String(row['title'] ?? ''));
    return words.every((word) => title.includes(word));
  });
}

/** The chart view as a one-card board: a trend for months, a ranking for everything else. */
export function deskBoard(
  dataset: Dataset,
  groupBy: DeskGroup,
  title: string,
): Board {
  const base = {
    id: 'chart',
    title,
    width: 'full' as const,
    dataset: dataset.id,
    filters: [],
    groupBy,
    measure: { op: 'count' as const },
  };
  return {
    version: 1,
    title,
    cards: [
      groupBy === 'month'
        ? { ...base, kind: 'trend', months: 12 }
        : { ...base, kind: 'bars', limit: 12 },
    ],
  };
}
