import type { LibraryLocale } from '@rainforest-dev/library-contract';
import {
  type PageAgentAppWords,
  PageAgentWorkspace,
} from '@rainforest-dev/page-agent/react';

import { rackApi } from '@/lib/paths';

/** What the reading room assistant offers first, and a line per tool, in each language. */
const WORDS: Record<LibraryLocale, PageAgentAppWords> = {
  zh: {
    intro:
      '問我待讀清單、追蹤的來源和主題、展覽市集或知識庫裡的劃線，或請我把它們做成一個畫面。',
    suggestions: [
      '把今天該讀的做成一份早報',
      '把第一層的文章做成可以左右滑的卡片',
      '這個月台北有哪些展覽？排成時間線',
    ],
    tools: {
      get_reading_queue: '讀了待讀清單',
      list_sources: '查了來源',
      list_topics: '查了主題',
      list_events: '查了展覽市集',
      search_kb: '搜尋了知識庫',
      read_kb_page: '讀了一頁知識庫',
    },
  },
  en: {
    intro:
      'Ask about the reading queue, the sources and topics you follow, exhibitions and markets, or your highlights, or ask for a view of them.',
    suggestions: [
      "Make a morning paper of today's reading",
      'Show the first tier as cards to swipe through',
      "What's on in Taipei this month? As a timeline",
    ],
    tools: {
      get_reading_queue: 'Read the queue',
      list_sources: 'Listed sources',
      list_topics: 'Listed topics',
      list_events: 'Listed events',
      search_kb: 'Searched the knowledge base',
      read_kb_page: 'Read a page',
    },
  },
};

/** The reading room's assistant: it reads the room with its tools and draws what you ask for. */
export function RackAssistant({ locale }: { locale: LibraryLocale }) {
  return (
    <PageAgentWorkspace
      api={rackApi('agent')}
      lang={locale}
      words={WORDS[locale]}
    />
  );
}
