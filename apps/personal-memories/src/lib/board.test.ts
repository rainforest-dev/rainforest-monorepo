import { runCard } from '@rainforest-dev/dashboard-kit';
import { describe, expect, it } from 'vitest';

import type { TimelineEvent } from '@/lib/server';

import { boardRows, MEMORY_STARTER_BOARD, memoryDataset } from './board.ts';

const event = (over: Partial<TimelineEvent>): TimelineEvent => ({
  id: Math.random().toString(36),
  source: 'line',
  at: '2025-11-07T09:00:00+08:00',
  author: 'Alice',
  chat: 'dm-alice',
  text: 'a secret',
  ...over,
});

describe('boardRows', () => {
  const rows = boardRows([
    event({}),
    event({ at: '2025-11-07T23:59:00+08:00' }),
    event({ author: 'Bob', at: '2025-12-01T00:30:00+08:00' }),
    event({
      source: 'photo',
      author: 'photo',
      chat: undefined,
      text: undefined,
      photo: {
        favorite: false,
        people: 0,
        screenshot: false,
        movie: false,
        burstPick: true,
        meta: { place: 'Tamsui' },
      },
    }),
  ]);

  it('folds events into counts and keeps no text', () => {
    expect(rows).toHaveLength(3);
    expect(
      rows.find((r) => r['author'] === 'Alice' && r['kind'] === '文字'),
    ).toMatchObject({ events: 2, weekday: '星期五', month: '2025-11' });
    expect(JSON.stringify(rows)).not.toContain('secret');
    for (const row of rows)
      expect(Object.keys(row).sort()).toEqual([
        'author',
        'chat',
        'events',
        'kind',
        'month',
        'place',
        'source',
        'weekday',
      ]);
  });

  it('reads the Taipei day from the offset, not the server clock', () => {
    expect(rows.find((r) => r['author'] === 'Bob')).toMatchObject({
      month: '2025-12',
      weekday: '星期一',
    });
  });

  it('draws the starter board from the counts', () => {
    const datasets = [memoryDataset(rows)];
    const total = MEMORY_STARTER_BOARD.cards.find((c) => c.id === 'total');
    const photos = MEMORY_STARTER_BOARD.cards.find((c) => c.id === 'photos');
    if (total?.kind !== 'stat' || photos?.kind !== 'stat')
      throw new Error('starter board changed');
    expect(runCard(total, datasets)).toMatchObject({ value: 4 });
    expect(runCard(photos, datasets)).toMatchObject({ value: 1 });
  });
});
