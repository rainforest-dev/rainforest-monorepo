import type { Board, Dataset } from '@rainforest-dev/dashboard-kit';
import {
  boardSchema,
  isDataCard,
  runCard,
} from '@rainforest-dev/dashboard-kit';
import { describe, expect, it } from 'vitest';

import {
  DESK_ALL,
  DESK_GROUPS,
  deskBoard,
  deskCollections,
  deskRows,
} from './workbench';

const dataset: Dataset = {
  id: 'library',
  label: 'Library',
  noun: { one: 'item', other: 'items' },
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    { name: 'collection', label: 'Collection', type: 'category' },
    { name: 'creator', label: 'Creator', type: 'category' },
    { name: 'topic', label: 'Topic', type: 'tags' },
    { name: 'month', label: 'Month', type: 'month' },
  ],
  rows: [
    { title: 'Tide Tables', collection: 'Books', month: '2026-03' },
    { title: 'Ｔｉｄｅ pools at night', collection: 'Notebooks' },
    { title: 'Harbour maps', collection: 'Books', month: '2026-04' },
  ],
};

const count = (board: Board) => {
  const card = board.cards[0]!;
  if (!isDataCard(card)) throw new Error('not a data card');
  return runCard(card, [dataset]);
};

describe('deskRows', () => {
  it('keeps every row until a control narrows it', () => {
    expect(
      deskRows(dataset, { collection: DESK_ALL, search: ' ' }),
    ).toHaveLength(3);
  });

  it('matches every search word in a title, whatever its case or width', () => {
    const titles = (search: string) =>
      deskRows(dataset, { collection: DESK_ALL, search }).map(
        (r) => r['title'],
      );
    expect(titles('TIDE')).toHaveLength(2);
    expect(titles('tide night')).toEqual(['Ｔｉｄｅ pools at night']);
    expect(titles('tide maps')).toEqual([]);
  });

  it('narrows to one collection and the search together', () => {
    expect(
      deskRows(dataset, { collection: 'Books', search: 'tide' }).map(
        (r) => r['title'],
      ),
    ).toEqual(['Tide Tables']);
  });
});

describe('deskCollections', () => {
  it('lists each collection once, in first-seen order', () => {
    expect(deskCollections(dataset)).toEqual(['Books', 'Notebooks']);
  });
});

describe('deskBoard', () => {
  it('is a board the kit accepts and can count, for every grouping', () => {
    for (const groupBy of DESK_GROUPS) {
      const board = boardSchema.parse(deskBoard(dataset, groupBy, 'By group'));
      expect(count(board).kind).toBe(groupBy === 'month' ? 'trend' : 'bars');
    }
  });

  it('counts the rows it is given', () => {
    const board = deskBoard(dataset, 'collection', 'By collection');
    expect(count(board)).toMatchObject({
      kind: 'bars',
      buckets: [
        expect.objectContaining({ key: 'Books', value: 2 }),
        expect.objectContaining({ key: 'Notebooks', value: 1 }),
      ],
    });
  });
});
