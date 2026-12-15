'use client';

import { SparklesIcon } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

import { useLibraryLocale } from './i18n-provider';

const LibraryAgentPanel = lazy(() => import('./library-agent-panel'));

/** Whether the browser offers WebMCP, so the page should offer its tools at once. */
const hasWebMcp = (): boolean =>
  typeof document !== 'undefined' &&
  Boolean(
    (document as { modelContext?: unknown }).modelContext ??
    (navigator as { modelContext?: unknown }).modelContext,
  );

const ASK_EVENT = 'library-agent:ask';

/** Opens the library assistant on this page and sends it `text`, as the search box's ask does. */
export function askLibraryAgent(text: string): void {
  window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: text }));
}

/**
 * The library assistant on every page: a button in the bar that opens a panel with the chat and
 * whatever the assistant, or a browser's own agent over WebMCP, drew for this page. The panel's
 * code loads with the first open, or at once where the browser has WebMCP.
 */
export function LibraryAgent() {
  const locale = useLibraryLocale();
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  useEffect(() => {
    if (hasWebMcp()) setLoaded(true);
    const onAsk = (event: Event) => {
      const text = (event as CustomEvent<unknown>).detail;
      if (typeof text !== 'string' || !text.trim()) return;
      setLoaded(true);
      setOpen(true);
      setAsk(text.trim());
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, []);
  const onOpen = useCallback(() => setOpen(true), []);
  const onClose = useCallback(() => setOpen(false), []);
  const onAsked = useCallback(() => setAsk(null), []);
  const label = locale === 'zh' ? '助理' : 'Assistant';
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        data-library-agent-toggle
        onClick={() => {
          setLoaded(true);
          setOpen((was) => !was);
        }}
        className="hover:bg-accent focus-visible:outline-ring inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm focus-visible:outline-2"
      >
        <SparklesIcon className="size-4" aria-hidden />
        <span className="max-sm:sr-only">{label}</span>
      </button>
      {loaded && (
        <Suspense fallback={null}>
          <LibraryAgentPanel
            locale={locale}
            open={open}
            onOpen={onOpen}
            onClose={onClose}
            ask={ask}
            onAsked={onAsked}
          />
        </Suspense>
      )}
    </>
  );
}
