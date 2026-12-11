import type { Board, Dataset } from '@rainforest-dev/dashboard-kit';
import {
  COLLECTION_OF_KIND,
  collectionLabel,
  getCollection,
  hallDimensionValue,
  type HallItem,
  type LibraryLocale,
} from '@rainforest-dev/library-contract';

const FIELDS = {
  zh: {
    label: '館藏',
    noun: { one: '館藏', other: '館藏' },
    title: '標題',
    collection: '館別',
    creator: '作者或來源',
    topic: '主題',
    month: '月份',
  },
  en: {
    label: 'Library',
    noun: { one: 'item', other: 'items' },
    title: 'Title',
    collection: 'Collection',
    creator: 'Creator',
    topic: 'Topic',
    month: 'Month',
  },
} as const;

/** Every topic an item is shelved under: the current prefix and the legacy one. */
function topicsOf(groups: readonly string[]): string[] {
  return groups
    .filter((g) => g.startsWith('topic:') || g.startsWith('tag:'))
    .map((g) => g.slice(g.indexOf(':') + 1))
    .filter(Boolean);
}

/**
 * The hall's shelves as one dataset for the desk: a row per item, with the three dimensions
 * every collection answers (topic, creator, month) and the collection it came from.
 */
export function deskDataset(
  items: readonly HallItem[],
  locale: LibraryLocale,
): Dataset {
  const f = FIELDS[locale];
  return {
    id: 'library',
    label: f.label,
    noun: f.noun,
    aliases: ['library', 'items', 'everything', 'all', '全部', '館藏', '項目'],
    fields: [
      {
        name: 'title',
        label: f.title,
        type: 'text',
        aliases: ['name', '書名', '標題'],
      },
      {
        name: 'collection',
        label: f.collection,
        type: 'category',
        aliases: ['collection', 'kind', 'type', '類型', '種類', '館別'],
      },
      {
        name: 'creator',
        label: f.creator,
        type: 'category',
        aliases: ['creator', 'author', 'source', 'site', '作者', '來源'],
      },
      {
        name: 'topic',
        label: f.topic,
        type: 'tags',
        aliases: ['topic', 'tag', 'subject', 'theme', '主題', '標籤', '題材'],
      },
      {
        name: 'month',
        label: f.month,
        type: 'month',
        aliases: ['month', 'date', 'added', 'time', '月份', '日期', '時間'],
      },
    ],
    rows: items.map((item) => ({
      id: `${item.kind}-${item.id}`,
      title: item.title,
      collection: collectionLabel(
        getCollection(COLLECTION_OF_KIND[item.kind]),
        locale,
      ),
      creator: hallDimensionValue(item.groups, 'creator') ?? undefined,
      topic: topicsOf(item.groups),
      month: hallDimensionValue(item.groups, 'month') ?? undefined,
      href: item.href,
    })),
  };
}

/** The board a reader starts from, before asking for anything. */
export function deskStarterBoard(locale: LibraryLocale): Board {
  const zh = locale === 'zh';
  const books = collectionLabel(getCollection('books'), locale);
  const notebooks = collectionLabel(getCollection('notebooks'), locale);
  const source = { dataset: 'library', filters: [] };
  return {
    version: 1,
    title: zh ? '圖書館的書桌' : 'Library desk',
    cards: [
      {
        kind: 'stat',
        id: 'total',
        title: zh ? '館藏總數' : 'Items',
        width: 'quarter',
        ...source,
        measure: { op: 'count' },
      },
      {
        kind: 'stat',
        id: 'books',
        title: books,
        width: 'quarter',
        dataset: 'library',
        filters: [{ field: 'collection', equals: books }],
        measure: { op: 'count' },
      },
      {
        kind: 'stat',
        id: 'notebooks',
        title: notebooks,
        width: 'quarter',
        dataset: 'library',
        filters: [{ field: 'collection', equals: notebooks }],
        measure: { op: 'count' },
      },
      {
        kind: 'stat',
        id: 'creators',
        title: zh ? '不同的作者或來源' : 'Creators',
        width: 'quarter',
        ...source,
        measure: { op: 'distinct', field: 'creator' },
      },
      {
        kind: 'trend',
        id: 'per-month',
        title: zh ? '每月新增' : 'Added per month',
        width: 'half',
        ...source,
        groupBy: 'month',
        measure: { op: 'count' },
        months: 12,
      },
      {
        kind: 'share',
        id: 'by-collection',
        title: zh ? '各館佔比' : 'By collection',
        width: 'half',
        ...source,
        groupBy: 'collection',
        measure: { op: 'count' },
        limit: 5,
      },
      {
        kind: 'bars',
        id: 'topics',
        title: zh ? '最多的主題' : 'Top topics',
        width: 'third',
        ...source,
        groupBy: 'topic',
        measure: { op: 'count' },
        limit: 6,
      },
      {
        kind: 'bars',
        id: 'top-creators',
        title: zh ? '最常出現的作者或來源' : 'Top creators',
        width: 'third',
        ...source,
        groupBy: 'creator',
        measure: { op: 'count' },
        limit: 6,
      },
      {
        kind: 'list',
        id: 'recent',
        title: zh ? '最近進館' : 'Recently added',
        width: 'third',
        ...source,
        columns: ['title', 'collection'],
        sortBy: 'month',
        limit: 6,
      },
    ],
  };
}
