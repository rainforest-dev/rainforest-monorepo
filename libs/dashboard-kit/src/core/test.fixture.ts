import type { Board, Dataset } from './schema';

/** A fictional shelf for tests. */
export const ITEMS: Dataset = {
  id: 'items',
  label: 'Library',
  noun: { one: 'item', other: 'items' },
  aliases: ['library'],
  fields: [
    { name: 'title', label: 'Title', type: 'text' },
    {
      name: 'collection',
      label: 'Collection',
      type: 'category',
      aliases: ['kind'],
    },
    {
      name: 'creator',
      label: 'Creator',
      type: 'category',
      aliases: ['author', '作者'],
    },
    { name: 'topic', label: 'Topic', type: 'tags', aliases: ['tag', '主題'] },
    { name: 'month', label: 'Month', type: 'month', aliases: ['added'] },
  ],
  rows: [
    {
      title: 'The Salt Archive',
      collection: 'books',
      creator: 'Mara Quill',
      topic: ['sea'],
      month: '2026-06',
      href: '/books/1',
    },
    {
      title: 'Lantern Weather',
      collection: 'books',
      creator: 'Mara Quill',
      topic: ['sea', 'winter'],
      month: '2026-08',
    },
    {
      title: 'Northbound Ferry',
      collection: 'books',
      creator: 'Tobiah Fenn',
      topic: ['sea'],
      month: '2026-08',
    },
    {
      title: 'Field Sketches',
      collection: 'notebooks',
      creator: 'Me',
      topic: ['garden'],
      month: '2026-07',
    },
    {
      title: 'Garden Plans',
      collection: 'notebooks',
      creator: 'Me',
      topic: ['garden'],
      month: '2026-08',
    },
    {
      title: 'On Tides',
      collection: 'articles',
      creator: 'Oren Vale',
      topic: [],
      month: '2025-12',
    },
  ],
};

export const EMPTY: Board = { version: 1, title: 'Desk', cards: [] };
