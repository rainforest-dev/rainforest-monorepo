import { runCard, shiftMonth } from './query';
import { ITEMS } from './test.fixture';

const common = {
  id: 'c',
  title: 'c',
  width: 'third' as const,
  dataset: 'items',
  filters: [],
};

describe('runCard', () => {
  it('counts rows and distinct values, after filters', () => {
    expect(
      runCard({ ...common, kind: 'stat', measure: { op: 'count' } }, [ITEMS]),
    ).toMatchObject({ value: 6 });
    expect(
      runCard(
        {
          ...common,
          kind: 'stat',
          filters: [{ field: 'collection', equals: 'Books' }],
          measure: { op: 'distinct', field: 'creator' },
        },
        [ITEMS],
      ),
    ).toMatchObject({ value: 2, total: 3 });
  });

  it('ranks tags, one bar per tag, and folds the rest into other', () => {
    const result = runCard(
      {
        ...common,
        kind: 'bars',
        groupBy: 'topic',
        measure: { op: 'count' },
        limit: 2,
      },
      [ITEMS],
    );
    expect(result).toEqual({
      kind: 'bars',
      buckets: [
        { key: 'sea', value: 3 },
        { key: 'garden', value: 2 },
      ],
      other: 1,
      total: 6,
    });
  });

  it('fills empty months across a year end', () => {
    const result = runCard(
      {
        ...common,
        kind: 'trend',
        groupBy: 'month',
        measure: { op: 'count' },
        months: 4,
      },
      [ITEMS],
    );
    expect(result).toMatchObject({
      buckets: [
        { key: '2026-05', value: 0 },
        { key: '2026-06', value: 1 },
        { key: '2026-07', value: 1 },
        { key: '2026-08', value: 3 },
      ],
    });
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('lists the newest rows first', () => {
    const result = runCard(
      {
        ...common,
        kind: 'list',
        columns: ['title'],
        sortBy: 'month',
        limit: 2,
      },
      [ITEMS],
    );
    expect(
      result.kind === 'list' && result.rows.map((r) => r['month']),
    ).toEqual(['2026-08', '2026-08']);
  });

  it('says when a dataset is missing rather than drawing zero', () => {
    expect(
      runCard(
        { ...common, dataset: 'gone', kind: 'stat', measure: { op: 'count' } },
        [ITEMS],
      ),
    ).toEqual({
      kind: 'missing',
      dataset: 'gone',
    });
  });
});
