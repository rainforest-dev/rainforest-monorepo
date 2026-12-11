import {
  applyOps,
  type Board,
  type Dataset,
  isDataCard,
  runCard,
} from '@rainforest-dev/dashboard-kit';
import type { HallItem } from '@rainforest-dev/library-contract';
import { describe, expect, it } from 'vitest';

import { deskDataset, deskStarterBoard } from './dataset';

const item = (
  kind: HallItem['kind'],
  id: string,
  groups: string[],
): HallItem => ({
  kind,
  id,
  title: `${kind} ${id}`,
  color: '#336699',
  groups,
  href: `/${kind}/${id}`,
});

const ITEMS: HallItem[] = [
  item('book', '1', ['topic:sea', 'creator:Wren', 'month:2026-03']),
  item('notebook', '2', ['tag:sea', 'tag:maps', 'month:2026-04']),
  item('article', '3', ['topic:maps', 'creator:Field Notes']),
  item('kb', '4', []),
];

const run = (board: Board, id: string, ds: Dataset) => {
  const card = board.cards.find((c) => c.id === id);
  if (!card || !isDataCard(card)) throw new Error(`no data card ${id}`);
  return runCard(card, [ds]);
};

describe('deskDataset', () => {
  const dataset = deskDataset(ITEMS, 'en');
  const row = (id: string) => dataset.rows.find((r) => r.id === id)!;

  it('reads topics under the current and the legacy prefix', () => {
    expect(row('book-1').topic).toEqual(['sea']);
    expect(row('notebook-2').topic).toEqual(['sea', 'maps']);
  });

  it('leaves a missing creator or month empty instead of a string', () => {
    expect(row('notebook-2').creator).toBeUndefined();
    expect(row('article-3').month).toBeUndefined();
    expect(row('kb-4')).toMatchObject({ creator: undefined, topic: [] });
  });

  it('names each kind by its collection, in the reader’s language', () => {
    const zh = deskDataset(ITEMS, 'zh');
    expect(new Set(dataset.rows.map((r) => r.collection)).size).toBe(4);
    expect(zh.rows[0]!.collection).not.toBe(dataset.rows[0]!.collection);
  });

  it('starts from a board whose cards all apply and count the fixture', () => {
    for (const locale of ['en', 'zh'] as const) {
      const ds = deskDataset(ITEMS, locale);
      const result = applyOps(
        { ...deskStarterBoard(locale), cards: [] },
        deskStarterBoard(locale).cards.map((card) => ({ op: 'add', card })),
        [ds],
      );
      expect(result.ok).toBe(true);
      const board = deskStarterBoard(locale);
      const byId = (id: string) => run(board, id, ds);
      expect(byId('total')).toMatchObject({ kind: 'stat', value: 4 });
      expect(byId('books')).toMatchObject({ kind: 'stat', value: 1 });
      expect(byId('creators')).toMatchObject({ kind: 'stat', value: 2 });
    }
  });

  it('counts every topic on the topics card', () => {
    const topics = run(deskStarterBoard('en'), 'topics', dataset);
    expect(topics).toMatchObject({
      kind: 'bars',
      buckets: expect.arrayContaining([
        expect.objectContaining({ key: 'sea', value: 2 }),
        expect.objectContaining({ key: 'maps', value: 2 }),
      ]),
    });
  });
});
