import type {
  PageAgentAppWords,
  PageAgentLang,
} from '@rainforest-dev/page-agent/react';

/** What the notebooks assistant offers first, and a line per notebook tool, in each language. */
export const ASSISTANT_WORDS: Record<PageAgentLang, PageAgentAppWords> = {
  zh: {
    intro:
      '問我筆記本裡寫了什麼，或請我把頁面做成看板、時間線，或並排原圖和辨識文字。',
    suggestions: [
      '把目前這本的未完成任務做成看板',
      '並排顯示最近三頁的原圖和辨識文字',
      '每本筆記本的頁數做成一條時間線',
    ],
    tools: {
      list_notebooks: '查了筆記本',
      get_notebook_pages: '讀了筆記頁',
      list_notebook_pages: '查了頁面清單',
    },
  },
  en: {
    intro:
      'Ask what the notebooks say, or ask for a board, a timeline, or pages beside their transcription.',
    suggestions: [
      'Make a board of the open tasks in the current notebook',
      'Show the last three pages beside their transcription',
      'Make a timeline of the notebooks and their page counts',
    ],
    tools: {
      list_notebooks: 'Listed notebooks',
      get_notebook_pages: 'Read pages',
      list_notebook_pages: 'Listed pages',
    },
  },
};
