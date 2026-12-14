import type {
  PageAgentAppWords,
  PageAgentLang,
} from '@rainforest-dev/page-agent/react';

/** What the books assistant offers first, and a line per book tool, in each language. */
export const ASSISTANT_WORDS: Record<PageAgentLang, PageAgentAppWords> = {
  zh: {
    intro:
      '問我書架上有什麼，或請我把書做成一面封面牆、一張比較表或一條閱讀路線。',
    suggestions: [
      '把還沒送到 Kindle 的書做成封面牆',
      '依標籤畫一張書的分布圖',
      '同一系列的書排成一條閱讀順序',
    ],
    tools: {
      list_books: '查了書單',
      get_book: '讀了一本書的資料',
      list_undelivered_books: '查了還沒送出的書',
      list_deliveries: '查了送書紀錄',
      list_tags: '查了標籤',
    },
  },
  en: {
    intro:
      'Ask what is on the shelves, or ask for a cover wall, a comparison or a reading route.',
    suggestions: [
      'Make a cover wall of books not yet sent to the Kindle',
      'Chart the books by tag',
      'Put each series in reading order',
    ],
    tools: {
      list_books: 'Listed books',
      get_book: 'Read a book’s details',
      list_undelivered_books: 'Listed books not yet sent',
      list_deliveries: 'Read the delivery log',
      list_tags: 'Listed tags',
    },
  },
};
