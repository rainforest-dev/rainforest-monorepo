import { applyOps, diffBoards, freshId } from './ops';
import type { Board, Card } from './schema';
import { EMPTY, ITEMS } from './test.fixture';

const stat: Card = {
  kind: 'stat',
  id: 'count',
  title: 'Items',
  width: 'quarter',
  dataset: 'items',
  filters: [],
  measure: { op: 'count' },
};
const bars: Card = {
  kind: 'bars',
  id: 'creators',
  title: 'By creator',
  width: 'third',
  dataset: 'items',
  filters: [],
  groupBy: 'creator',
  measure: { op: 'count' },
  limit: 8,
};
const board: Board = { ...EMPTY, cards: [stat, bars] };

describe('applyOps', () => {
  it('adds, moves, replaces and removes in one atomic step', () => {
    const note: Card = {
      kind: 'note',
      id: 'n',
      title: 'Note',
      width: 'third',
      text: 'hi',
    };
    const result = applyOps(
      board,
      [
        { op: 'add', card: note, after: null },
        { op: 'move', id: 'count', after: 'creators' },
        { op: 'replace', id: 'creators', card: { ...bars, width: 'full' } },
        { op: 'retitle', title: 'Mine' },
      ],
      [ITEMS],
    );
    expect(result.ok && result.board.cards.map((c) => c.id)).toEqual([
      'n',
      'creators',
      'count',
    ]);
    expect(result.ok && result.board.title).toBe('Mine');
  });

  it('rejects the whole list when one op names a missing card', () => {
    const result = applyOps(
      board,
      [
        { op: 'remove', id: 'count' },
        { op: 'remove', id: 'nope' },
      ],
      [ITEMS],
    );
    expect(result).toEqual({ ok: false, error: 'No card nope' });
    expect(board.cards).toHaveLength(2);
  });

  it('rejects a card whose field does not exist or is the wrong type', () => {
    const wrong = applyOps(
      board,
      [{ op: 'replace', id: 'creators', card: { ...bars, groupBy: 'title' } }],
      [ITEMS],
    );
    expect(wrong).toMatchObject({
      ok: false,
      error: expect.stringContaining('text field'),
    });
    const missing = applyOps(
      board,
      [{ op: 'add', card: { ...stat, id: 'x', dataset: 'films' } }],
      [ITEMS],
    );
    expect(missing).toMatchObject({ ok: false, error: 'x: no dataset films' });
  });

  it('rejects a duplicate id', () => {
    expect(applyOps(board, [{ op: 'add', card: stat }], [ITEMS]).ok).toBe(
      false,
    );
  });
});

describe('diffBoards', () => {
  it('marks added, changed, moved and removed cards, keeping removed ones in place', () => {
    const after: Board = {
      ...board,
      cards: [
        { ...bars, title: 'Creators' },
        { ...stat, id: 'new' },
      ],
    };
    const diff = diffBoards(board, after);
    expect(diff.cards.map((c) => [c.card.id, c.change])).toEqual([
      ['count', 'removed'],
      ['creators', 'changed'],
      ['new', 'added'],
    ]);
  });

  it('ignores key order, so a parsed card is not marked changed', () => {
    const reordered = Object.fromEntries(
      Object.entries(stat).reverse(),
    ) as Card;
    expect(
      diffBoards(board, { ...board, cards: [reordered, bars] }).cards.every(
        (c) => !c.change,
      ),
    ).toBe(true);
  });

  it('marks a reorder as moved', () => {
    const after: Board = { ...board, cards: [bars, stat] };
    expect(
      diffBoards(board, after).cards.some((c) => c.change === 'moved'),
    ).toBe(true);
  });

  it('marks only the card that moved, not the ones it passed', () => {
    const three: Board = {
      ...board,
      cards: [
        { ...stat, id: 'a' },
        { ...stat, id: 'b' },
        { ...stat, id: 'c' },
      ],
    };
    const [a, b, c] = three.cards;
    const diff = diffBoards(three, { ...three, cards: [b!, c!, a!] });
    expect(diff.cards.map((x) => [x.card.id, x.change])).toEqual([
      ['b', undefined],
      ['c', undefined],
      ['a', 'moved'],
    ]);
  });
});

describe('freshId', () => {
  it('slugs a hint and avoids ids on the board', () => {
    expect(freshId(board, 'Items by Creator!')).toBe('items-by-creator');
    expect(freshId(board, 'count')).toBe('count-2');
    expect(freshId(board, '每月')).toBe('card');
  });
});
