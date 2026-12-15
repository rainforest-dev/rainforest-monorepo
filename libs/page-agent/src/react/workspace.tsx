import { registerTools } from '@ui-sdk/react/agent';
import { Button } from '@ui-sdk/react/button';
import { type ReactNode, useEffect, useState } from 'react';

import { PageAgentChat } from './chat';
import {
  type PageAgentAppWords,
  pageAgentLabels,
  type PageAgentLang,
  WORKSPACE_LABELS,
} from './labels';
import { createPageBridge } from './presence';
import { usePageAgentChat } from './use-page-agent';
import { PageAgentView, VIEW_EDIT_LABELS } from './view';
import { useLatestView, usePageWebMcp } from './webmcp';

/**
 * A whole assistant page: what the agent made on the left, the chat on the right, and the
 * app's own controls (if any) under the view, where the agent can read and work them like
 * the person does. It brings its own page bridge and offers it to a browser's agent over WebMCP,
 * with `render` and the app's tools, so a visitor's own agent can draw here with no model on
 * the server.
 */
export function PageAgentWorkspace({
  api = '/api/agent',
  toolsApi = `${api}/tools`,
  lang,
  words,
  children,
}: {
  api?: string;
  /** Where the app's tools are listed and run for a browser's own agent: `${api}/tools`. */
  toolsApi?: string;
  lang: PageAgentLang;
  words: PageAgentAppWords;
  children?: ReactNode;
}) {
  const [agent] = useState(() => createPageBridge());
  useEffect(
    () => registerTools(agent, { allow: (step) => !step.confirm }),
    [agent],
  );
  const chat = usePageAgentChat({ api, agent });
  const page = usePageWebMcp({ toolsApi });
  const { view, fromPage } = useLatestView(chat.view, page.view);
  const t = WORKSPACE_LABELS[lang];
  return (
    <div className="grid grid-cols-1 items-start gap-6 font-sans xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-w-0 flex-col gap-6">
        {view ? (
          <section
            aria-label={view.title}
            data-generated-view
            className="border-primary/40 bg-card text-card-foreground flex flex-col gap-4 rounded-xl border p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-muted-foreground text-xs">
                  {fromPage ? t.madeByBrowserAgent : t.madeForYou}
                </p>
                <h2 className="text-lg font-semibold">{view.title}</h2>
              </div>
              <Button
                className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => (fromPage ? page.closeView() : chat.closeView())}
              >
                {t.closeView}
              </Button>
            </div>
            <PageAgentView
              view={view}
              edit={fromPage ? undefined : chat.edit}
              labels={VIEW_EDIT_LABELS[lang]}
            />
          </section>
        ) : (
          !children && (
            <p className="border-border text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
              {t.empty}
            </p>
          )
        )}
        {children}
      </div>
      <PageAgentChat
        chat={chat}
        labels={pageAgentLabels(lang, words)}
        className="xl:sticky xl:top-[calc(var(--library-top,0rem)+1rem)] xl:h-[calc(100dvh-var(--library-top,0rem)-2rem)]"
      />
    </div>
  );
}
