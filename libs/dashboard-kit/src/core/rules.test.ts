import { applyOps } from './ops';
import { createModelPlanner } from './planner';
import { planWithRules, rulePlanner, starterCards } from './rules';
import type { Board, Card } from './schema';
import { EMPTY, ITEMS } from './test.fixture';

const plan = (
  prompt: string,
  board: Board = EMPTY,
  selectedId?: string,
  locale = 'en',
) => planWithRules({ prompt, board, selectedId, datasets: [ITEMS], locale });

const only = (
  prompt: string,
  board?: Board,
  selectedId?: string,
  locale?: string,
) => {
  const p = plan(prompt, board, selectedId, locale);
  expect(p.ops).toHaveLength(1);
  return p.ops[0]!;
};

const added = (prompt: string, locale?: string) => {
  const op = only(prompt, EMPTY, undefined, locale);
  if (op.op !== 'add') throw new Error(`expected add, got ${op.op}`);
  return op.card;
};

describe('planWithRules', () => {
  it('reads a trend', () => {
    expect(added('items per month')).toMatchObject({
      kind: 'trend',
      groupBy: 'month',
      width: 'half',
    });
    expect(added('每月新增趨勢', 'zh')).toMatchObject({
      kind: 'trend',
      title: '每月items',
    });
  });

  it('reads a ranking by a named field, aliases included', () => {
    expect(added('top authors')).toMatchObject({
      kind: 'bars',
      groupBy: 'creator',
      title: 'Items by creator',
    });
    expect(added('各主題的數量', 'zh')).toMatchObject({
      kind: 'bars',
      groupBy: 'topic',
    });
  });

  it('reads a value as a filter', () => {
    expect(added('how many books')).toMatchObject({
      kind: 'stat',
      filters: [{ field: 'collection', equals: 'books' }],
    });
  });

  it('reads distinct counts', () => {
    expect(added('how many different creators')).toMatchObject({
      kind: 'stat',
      measure: { op: 'distinct', field: 'creator' },
    });
  });

  it('reads a share and a list', () => {
    expect(added('share of collection')).toMatchObject({
      kind: 'share',
      groupBy: 'collection',
    });
    expect(added('recent items')).toMatchObject({
      kind: 'list',
      sortBy: 'month',
    });
  });

  it('keeps a note in the owner’s words', () => {
    expect(added('note: read more poetry')).toMatchObject({
      kind: 'note',
      text: 'read more poetry',
    });
  });

  const withCards: Board = { ...EMPTY, cards: starterCards(EMPTY, [ITEMS]) };
  const trendId = withCards.cards.find((c) => c.kind === 'trend')!.id;

  it('filters the selected card', () => {
    const op = only('only notebooks', withCards, trendId);
    expect(op).toMatchObject({
      op: 'replace',
      card: {
        kind: 'trend',
        filters: [{ field: 'collection', equals: 'notebooks' }],
      },
    });
  });

  it('reshapes the selected card', () => {
    expect(only('show this as a list', withCards, trendId)).toMatchObject({
      op: 'replace',
      card: { kind: 'list' },
    });
  });

  it('widens, moves and removes the selected card', () => {
    expect(only('make it wider', withCards, trendId)).toMatchObject({
      card: { width: 'full' },
    });
    expect(only('move it to the top', withCards, trendId)).toEqual({
      op: 'move',
      id: trendId,
      after: null,
    });
    expect(only('刪掉這張', withCards, trendId)).toEqual({
      op: 'remove',
      id: trendId,
    });
  });

  it('renames the board from quoted text', () => {
    expect(only('rename the board "Reading desk"')).toEqual({
      op: 'retitle',
      title: 'Reading desk',
    });
  });

  it('starts an overview that applies cleanly', () => {
    const p = plan('give me an overview');
    expect(p.ops.length).toBeGreaterThan(3);
    expect(applyOps(EMPTY, p.ops, [ITEMS]).ok).toBe(true);
  });

  it('counts with the dataset’s own measure when its rows are already counts', () => {
    const counted = {
      ...ITEMS,
      defaultMeasure: { op: 'sum' as const, field: 'n' },
      fields: [
        ...ITEMS.fields,
        { name: 'n', label: 'N', type: 'number' as const },
      ],
    };
    const p = planWithRules({
      prompt: 'top creators',
      board: EMPTY,
      datasets: [counted],
    });
    expect(p.ops[0]).toMatchObject({
      card: { measure: { op: 'sum', field: 'n' } },
    });
  });

  it('says so when it cannot tell', () => {
    expect(plan('sing me a song').ops).toEqual([]);
    expect(plan('remove it').summary).toMatch(/select a card/i);
  });

  it('only proposes boards that apply', () => {
    for (const prompt of [
      'top topics',
      'books per month',
      'share of creators',
      'list of notebooks',
      'how many sea',
    ])
      expect(applyOps(EMPTY, plan(prompt).ops, [ITEMS])).toMatchObject({
        ok: true,
      });
  });
});

describe('createModelPlanner', () => {
  it('rejects a cancelled request instead of answering with the rules', async () => {
    const controller = new AbortController();
    const fallback = vi.fn(rulePlanner);
    const planner = createModelPlanner(async () => {
      controller.abort();
      throw new DOMException('aborted', 'AbortError');
    }, fallback);
    await expect(
      planner({
        prompt: 'top creators',
        board: EMPTY,
        datasets: [ITEMS],
        signal: controller.signal,
      }),
    ).rejects.toThrow('aborted');
    expect(fallback).not.toHaveBeenCalled();
  });

  const card: Card = {
    kind: 'stat',
    id: 'm',
    title: 'M',
    width: 'quarter',
    dataset: 'items',
    filters: [],
    measure: { op: 'count' },
  };

  it('uses a valid model answer', async () => {
    const planner = createModelPlanner(
      async () => ({ summary: 'Add M.', ops: [{ op: 'add', card }] }),
      rulePlanner,
    );
    expect(
      await planner({ prompt: 'x', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'model', summary: 'Add M.' });
  });

  it('falls back to the rules when the answer does not apply or the model throws', async () => {
    const bad = createModelPlanner(
      async () => ({ summary: 'x', ops: [{ op: 'remove', id: 'ghost' }] }),
      rulePlanner,
    );
    expect(
      await bad({ prompt: 'top creators', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'rules' });
    const down = createModelPlanner(async () => {
      throw new Error('no model');
    }, rulePlanner);
    expect(
      await down({ prompt: 'top creators', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'rules' });
  });
});
