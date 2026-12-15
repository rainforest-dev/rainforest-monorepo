'use client';

import {
  LibraryBar,
  SectionNav,
  useLibraryLocale,
  useLibraryT,
} from '@rainforest-dev/library-shell';
import {
  PageAgentView,
  useLatestView,
  usePageAgentChat,
  usePageWebMcp,
  VIEW_EDIT_LABELS,
  WEBMCP_BANNER_LABELS,
  WebMcpBanner,
} from '@rainforest-dev/page-agent/react';
import { Button } from '@ui-sdk/react/button';
import { useEffect, useMemo, useState } from 'react';

import {
  DESK_INITIAL,
  deskDataset,
  type DeskState,
  type HallItemsPayload,
  readItemsCache,
  writeItemsCache,
} from '@/lib';
import { HALL_NAMESPACE } from '@/locales';

import { agent } from './agent';
import { DeskChat } from './DeskChat';
import { Workbench } from './Workbench';

/**
 * The desk: the hall's shelves behind four controls, and an assistant that can answer, search
 * the library or work those controls. It reads the same `/api/items` the hall does, so it needs
 * nothing new from any collection.
 */
export function DeskApp() {
  const locale = useLibraryLocale();
  const t = useLibraryT(HALL_NAMESPACE);
  const [payload, setPayload] = useState<HallItemsPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<DeskState>(DESK_INITIAL);
  const chat = usePageAgentChat({ api: '/api/agent', agent });
  // A browser's own agent can draw here too, over WebMCP, with no model on the server.
  const page = usePageWebMcp({
    toolsApi: '/api/agent/tools',
    bridge: agent,
  });
  const { view, fromPage } = useLatestView(chat.view, page.view);

  useEffect(() => {
    const cached = readItemsCache();
    if (cached) setPayload(cached);
    const controller = new AbortController();
    fetch('/api/items', { cache: 'no-store', signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<HallItemsPayload>;
      })
      .then((next) => {
        setPayload(next);
        writeItemsCache(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const dataset = useMemo(
    () => (payload ? deskDataset(payload.items, locale) : null),
    [payload, locale],
  );

  return (
    <>
      <WebMcpBanner page={page} labels={WEBMCP_BANNER_LABELS[locale]} />
      <LibraryBar
        current="hall"
        assistant={false}
        sections={
          <SectionNav
            label={t('desk.sections')}
            current="desk"
            items={[
              { id: 'hall', label: t('desk.hall'), href: '/' },
              { id: 'desk', label: t('desk.title'), href: '/desk' },
            ]}
          />
        }
      />
      <main className="mx-auto w-full max-w-[96rem] px-4 py-6 lg:px-6">
        <h1 className="sr-only">{t('desk.title')}</h1>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-6">
            {view && (
              <section
                aria-label={view.title}
                data-generated-view
                className="border-primary/40 bg-card text-card-foreground flex flex-col gap-4 rounded-xl border p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-muted-foreground text-xs">
                      {t(
                        fromPage
                          ? 'desk.generated.byBrowserAgent'
                          : 'desk.generated.label',
                      )}
                    </p>
                    <h2 className="text-lg font-semibold">{view.title}</h2>
                  </div>
                  <Button
                    className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                    onClick={() =>
                      fromPage ? page.closeView() : chat.closeView()
                    }
                  >
                    {t('desk.generated.close')}
                  </Button>
                </div>
                <PageAgentView
                  view={view}
                  edit={fromPage ? undefined : chat.edit}
                  labels={VIEW_EDIT_LABELS[locale]}
                />
              </section>
            )}
            {failed && !dataset ? (
              <p role="alert" className="text-destructive text-sm">
                {t('desk.failed')}
              </p>
            ) : !dataset ? (
              <p role="status" className="text-muted-foreground text-sm">
                {t('desk.loading')}
              </p>
            ) : (
              <Workbench
                dataset={dataset}
                state={state}
                onChange={(patch) =>
                  setState((prev) => ({ ...prev, ...patch }))
                }
              />
            )}
          </div>
          <DeskChat chat={chat} />
        </div>
      </main>
    </>
  );
}
