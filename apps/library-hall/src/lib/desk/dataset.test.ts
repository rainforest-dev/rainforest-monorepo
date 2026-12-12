import type { HallItem } from '@rainforest-dev/library-contract';
import { describe, expect, it } from 'vitest';

import { deskDataset } from './dataset';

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
});
