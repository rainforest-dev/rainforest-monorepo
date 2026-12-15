'use client';

import type { LibraryLocale } from '@rainforest-dev/library-contract';
import {
  type ChatPage,
  createPageBridge,
  indexedDbConversation,
  type PageAgentAppWords,
  PageAgentChat,
  pageAgentLabels,
  PageAgentView,
  useLatestView,
  usePageAgentChat,
  usePageWebMcp,
  VIEW_EDIT_LABELS,
  WEBMCP_BANNER_LABELS,
  WebMcpBanner,
  WORKSPACE_LABELS,
} from '@rainforest-dev/page-agent/react';
import { XIcon } from 'lucide-react';
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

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
 * On a phone the panel is a sheet over the page's lower part, at one of three heights: a peek
 * at the input, half the screen, or all of it under the bar.
 */
export const SHEET_DETENTS = ['peek', 'half', 'full'] as const;
export type SheetDetent = (typeof SHEET_DETENTS)[number];
const DETENT_HEIGHT: Record<SheetDetent, string> = {
  peek: '32dvh',
  half: '60dvh',
  full: 'calc(100dvh - var(--library-top) - var(--library-tab-bar, 0px))',
};

/** The detent nearest a height in pixels, measured on the sheet as it is laid out here. */
function nearestDetent(height: number, sheet: HTMLElement): SheetDetent {
  const measured = SHEET_DETENTS.map((detent) => {
    sheet.style.setProperty('--sheet', DETENT_HEIGHT[detent]);
    return [detent, sheet.getBoundingClientRect().height] as const;
  });
  sheet.style.removeProperty('--sheet');
  return measured.reduce((best, next) =>
    Math.abs(next[1] - height) < Math.abs(best[1] - height) ? next : best,
  )[0];
}

/** The page the panel opened on, as the chat shows it and tells the model. */
function currentPage(): ChatPage {
  const title = document.title.trim() || location.pathname;
  return {
    title: title.slice(0, 200),
    path: `${location.pathname}${location.search}`.slice(0, 500),
  };
}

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
  ask,
  onAsked,
}: {
  locale: LibraryLocale;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** A question from elsewhere on the page (the search box) to send once the chat is ready. */
  ask?: string | null;
  onAsked?: () => void;
}) {
  const [agent] = useState(() => createPageBridge());
  // Every collection is on this one origin, so the conversation follows the reader between them.
  const [conversation] = useState(() => indexedDbConversation('library'));
  const [here] = useState(currentPage);
  const page = usePageWebMcp({
    toolsApi: `${LIBRARY_AGENT_API}/tools`,
    bridge: agent,
  });
  const chat = usePageAgentChat({
    api: LIBRARY_AGENT_API,
    agent,
    conversation,
    page: here,
  });
  const { ready, send } = chat;
  useEffect(() => {
    if (ask && ready) {
      send(ask);
      onAsked?.();
    }
  }, [ask, ready, send, onAsked]);
  const { view, fromPage } = useLatestView(chat.view, page.view);
  const viewId = view?.id;
  useEffect(() => {
    if (viewId) onOpen();
  }, [viewId, onOpen]);
  const t = WORKSPACE_LABELS[locale];
  const [detent, setDetent] = useState<SheetDetent>('half');
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; height: number } | null>(null);
  // Dragging the handle follows the finger, then settles on the nearest height; a tap steps
  // to the next one, so the sheet works without a drag too.
  const onHandleDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!sheet.current) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      y: event.clientY,
      height: sheet.current.getBoundingClientRect().height,
    };
  };
  const onHandleMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current || !sheet.current) return;
    const height = drag.current.height + drag.current.y - event.clientY;
    sheet.current.style.setProperty(
      '--sheet-drag',
      `${Math.max(height, 80)}px`,
    );
  };
  const onHandleUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = drag.current;
    drag.current = null;
    if (!start || !sheet.current) return;
    sheet.current.style.removeProperty('--sheet-drag');
    const moved = start.y - event.clientY;
    if (Math.abs(moved) < 6) {
      setDetent(
        (now) =>
          SHEET_DETENTS[
            (SHEET_DETENTS.indexOf(now) + 1) % SHEET_DETENTS.length
          ]!,
      );
      return;
    }
    setDetent(nearestDetent(start.height + moved, sheet.current));
  };
  const labels = pageAgentLabels(locale, WORDS[locale]);

  return (
    <>
      <WebMcpBanner
        page={page}
        labels={{
          ...WEBMCP_BANNER_LABELS[locale],
          tools: {
            ...WEBMCP_BANNER_LABELS[locale].tools,
            ...WORDS[locale].tools,
          },
        }}
      />
      <div
        ref={sheet}
        data-library-agent
        data-detent={detent}
        hidden={!open}
        style={{ '--sheet-height': DETENT_HEIGHT[detent] } as CSSProperties}
        className="bg-background border-border top-(--library-top,0px) bottom-(--library-tab-bar,0px) max-sm:h-(--sheet-drag,var(--sheet,var(--sheet-height))) fixed inset-x-0 z-40 flex flex-col gap-3 overflow-y-auto border-l p-3 font-sans shadow-xl max-sm:top-auto max-sm:rounded-t-2xl max-sm:border-l-0 max-sm:border-t max-sm:pt-1 sm:left-auto sm:w-[30rem]"
      >
        <div className="relative flex justify-end max-sm:justify-center">
          <button
            type="button"
            data-sheet-handle
            aria-label={
              locale === 'zh'
                ? '調整助理的高度'
                : "Change the assistant's height"
            }
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={() => {
              drag.current = null;
              sheet.current?.style.removeProperty('--sheet-drag');
            }}
            className="flex h-8 w-24 shrink-0 touch-none items-center justify-center sm:hidden"
          >
            <span
              aria-hidden
              className="bg-muted-foreground/40 h-1 w-10 rounded-full"
            />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={locale === 'zh' ? '關閉助理' : 'Close the assistant'}
            className="hover:bg-accent focus-visible:outline-ring inline-flex size-8 items-center justify-center rounded-md focus-visible:outline-2 max-sm:absolute max-sm:right-0 max-sm:top-0"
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
        <PageAgentChat
          chat={chat}
          labels={labels}
          className="min-h-96 flex-1 max-sm:min-h-0"
        />
      </div>
    </>
  );
}
