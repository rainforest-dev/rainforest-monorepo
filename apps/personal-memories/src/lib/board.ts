import type { Board, DataRow, Dataset } from '@rainforest-dev/dashboard-kit';

import type { TimelineEvent } from '@/lib/server';

import { SOURCES } from './sources.ts';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const kindOf = (e: TimelineEvent): string =>
  e.photo?.movie
    ? '影片'
    : e.source === 'photo'
      ? '照片'
      : e.media?.length
        ? '圖片訊息'
        : '文字';

/**
 * The timeline folded into counts for the board: one row per month, source, author, chat,
 * kind, weekday and photo place, carrying how many events fell there. Message text, media and
 * exact times stay on the server, but the names of people, chats and places do reach the
 * browser (and the on-device model's prompt), so `/board` must stay behind the album's access
 * gate like every other page. A year of events becomes a few thousand rows to regroup.
 */
export function boardRows(events: readonly TimelineEvent[]): DataRow[] {
  const label = new Map(SOURCES.map((s) => [s.source, s.label]));
  const rows = new Map<string, DataRow & { events: number }>();
  for (const e of events) {
    const month = e.at.slice(0, 7);
    // `at` carries the +08:00 offset, so the date part is already the Taipei day.
    const weekday =
      WEEKDAYS[new Date(`${e.at.slice(0, 10)}T00:00:00Z`).getUTCDay()] ?? '';
    const row = {
      month,
      source: label.get(e.source) ?? e.source,
      author: e.author,
      chat: e.chat ?? '',
      kind: kindOf(e),
      weekday: `星期${weekday}`,
      place: e.photo?.meta?.place ?? '',
    };
    const key = Object.values(row).join('\u0000');
    const found = rows.get(key);
    if (found) found.events++;
    else rows.set(key, { ...row, events: 1 });
  }
  return [...rows.values()];
}

export function memoryDataset(rows: DataRow[]): Dataset {
  return {
    id: 'memories',
    label: '回憶',
    noun: { one: '紀錄', other: '紀錄' },
    aliases: ['回憶', '紀錄', '事件', 'memories', 'events', '全部'],
    defaultMeasure: { op: 'sum', field: 'events' },
    fields: [
      {
        name: 'month',
        label: '月份',
        type: 'month',
        aliases: ['月', '時間', 'month'],
      },
      {
        name: 'source',
        label: '來源',
        type: 'category',
        aliases: ['source', '管道'],
      },
      {
        name: 'author',
        label: '誰',
        type: 'category',
        aliases: ['author', '作者', '人', '誰', '發送者'],
      },
      {
        name: 'chat',
        label: '聊天室',
        type: 'category',
        aliases: ['chat', '對話', '群組'],
      },
      {
        name: 'kind',
        label: '類型',
        type: 'category',
        aliases: ['kind', '種類', '形式'],
      },
      {
        name: 'weekday',
        label: '星期',
        type: 'category',
        aliases: ['weekday', '星期幾', '週幾', '禮拜'],
      },
      {
        name: 'place',
        label: '地點',
        type: 'category',
        aliases: ['place', '哪裡', '地方'],
      },
      {
        name: 'events',
        label: '則數',
        type: 'number',
        aliases: ['count', '數量'],
      },
    ],
    rows,
  };
}

const sum = { op: 'sum', field: 'events' } as const;
const all = { dataset: 'memories', filters: [] };

export const MEMORY_STARTER_BOARD: Board = {
  version: 1,
  title: '回憶看板',
  cards: [
    {
      kind: 'stat',
      id: 'total',
      title: '全部紀錄',
      width: 'quarter',
      ...all,
      measure: sum,
    },
    {
      kind: 'stat',
      id: 'photos',
      title: '照片',
      width: 'quarter',
      dataset: 'memories',
      filters: [{ field: 'kind', equals: '照片' }],
      measure: sum,
    },
    {
      kind: 'stat',
      id: 'people',
      title: '出現過的人',
      width: 'quarter',
      ...all,
      measure: { op: 'distinct', field: 'author' },
    },
    {
      kind: 'stat',
      id: 'months',
      title: '有紀錄的月份',
      width: 'quarter',
      ...all,
      measure: { op: 'distinct', field: 'month' },
    },
    {
      kind: 'trend',
      id: 'per-month',
      title: '每月紀錄',
      width: 'half',
      ...all,
      groupBy: 'month',
      measure: sum,
      months: 12,
    },
    {
      kind: 'share',
      id: 'by-source',
      title: '來源佔比',
      width: 'half',
      ...all,
      groupBy: 'source',
      measure: sum,
      limit: 5,
    },
    {
      kind: 'bars',
      id: 'by-author',
      title: '誰最常出現',
      width: 'third',
      ...all,
      groupBy: 'author',
      measure: sum,
      limit: 6,
    },
    {
      kind: 'bars',
      id: 'by-weekday',
      title: '星期幾最熱鬧',
      width: 'third',
      ...all,
      groupBy: 'weekday',
      measure: sum,
      limit: 7,
    },
    {
      kind: 'bars',
      id: 'by-chat',
      title: '最熱絡的聊天室',
      width: 'third',
      ...all,
      groupBy: 'chat',
      measure: sum,
      limit: 6,
    },
  ],
};
