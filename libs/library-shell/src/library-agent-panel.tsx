'use client';

import type { LibraryLocale } from '@rainforest-dev/library-contract';
import {
  createPageBridge,
  type PageAgentAppWords,
  PageAgentChat,
  pageAgentLabels,
  PageAgentView,
  useLatestView,
  usePageAgentChat,
  usePageWebMcp,
  VIEW_EDIT_LABELS,
  WORKSPACE_LABELS,
} from '@rainforest-dev/page-agent/react';
import { registerTools } from '@ui-sdk/react/agent';
import { XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

/** The library assistant's route on the hall, the same origin for every collection. */
export const LIBRARY_AGENT_API = '/api/agent';

const WORDS: Record<LibraryLocale, PageAgentAppWords> = {
  zh: {
    intro:
      '問我這一頁或整個圖書館的任何事：書、筆記本、報架、展覽和知識庫，或請我做一個畫面。',
    suggestions: [
      '把這一頁的內容整理成一張總覽',
      '把今天該讀的做成一份早報',
      '這個月有哪些展覽？排成時間線',
    ],
    tools: {
      search_library: '搜尋了圖書館',
      list_books: '查了書',
      get_book: '讀了一本書',
      list_tags: '查了標籤',
      list_notebooks: '查了筆記本',
      list_notebook_pages: '查了頁面清單',
      get_notebook_pages: '讀了筆記頁',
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
      'Ask about this page or anything in the library: books, notebooks, the rack, exhibitions and the knowledge base, or ask for a view.',
    suggestions: [
      'Sum up this page in one overview',
      "Make a morning paper of today's reading",
      "What's on this month? As a timeline",
    ],
    tools: {
      search_library: 'Searched the library',
      list_books: 'Listed books',
      get_book: 'Read a book',
      list_tags: 'Listed tags',
      list_notebooks: 'Listed notebooks',
      list_notebook_pages: 'Listed pages',
      get_notebook_pages: 'Read pages',
      get_reading_queue: 'Read the queue',
      list_sources: 'Listed sources',
      list_topics: 'Listed topics',
      list_events: 'Listed events',
      search_kb: 'Searched the knowledge base',
      read_kb_page: 'Read a page',
    },
  },
};

/**
 * The library assistant's panel, loaded with the first open, or at once in a browser with
 * WebMCP. It brings the page's ui-sdk bridge and offers it, `render` and the library's tools to
 * a browser's own agent; a render from either opens the panel with the view in it.
 */
export default function LibraryAgentPanel({
  locale,
  open,
  onOpen,
  onClose,
}: {
  locale: LibraryLocale;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [agent] = useState(() => createPageBridge());
  useEffect(
    () => registerTools(agent, { allow: (step) => !step.confirm }),
    [agent],
  );
  const page = usePageWebMcp({ toolsApi: `${LIBRARY_AGENT_API}/tools` });
  const chat = usePageAgentChat({ api: LIBRARY_AGENT_API, agent });
  const { view, fromPage } = useLatestView(chat.view, page.view);
  const viewId = view?.id;
  useEffect(() => {
    if (viewId) onOpen();
  }, [viewId, onOpen]);
  const t = WORKSPACE_LABELS[locale];
  const labels = pageAgentLabels(locale, WORDS[locale]);

  return (
    <div
      data-library-agent
      hidden={!open}
      className="bg-background border-border top-(--library-top,0px) bottom-(--library-tab-bar,0px) fixed inset-x-0 z-40 flex flex-col gap-3 overflow-y-auto border-l p-3 font-sans shadow-xl sm:left-auto sm:w-[30rem]"
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClose}
          aria-label={locale === 'zh' ? '關閉助理' : 'Close the assistant'}
          className="hover:bg-accent focus-visible:outline-ring inline-flex size-8 items-center justify-center rounded-md focus-visible:outline-2"
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      </div>
      {view && (
        <section
          aria-label={view.title}
          data-generated-view
          className="border-primary/40 bg-card text-card-foreground flex flex-col gap-3 rounded-xl border p-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-muted-foreground text-xs">
                {fromPage ? t.madeByBrowserAgent : t.madeForYou}
              </p>
              <h2 className="text-base font-semibold">{view.title}</h2>
            </div>
            <button
              type="button"
              className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2"
              onClick={() => (fromPage ? page.closeView() : chat.closeView())}
            >
              {t.closeView}
            </button>
          </div>
          <PageAgentView
            view={view}
            edit={fromPage ? undefined : chat.edit}
            labels={VIEW_EDIT_LABELS[locale]}
          />
        </section>
      )}
      <PageAgentChat chat={chat} labels={labels} className="min-h-96 flex-1" />
    </div>
  );
}
