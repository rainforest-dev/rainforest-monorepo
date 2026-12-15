import type { PageWebMcp } from './webmcp';

/** The banner's strings, in the page's language. */
export interface WebMcpBannerLabels {
  /** While a call runs. */
  working: string;
  /** Once the calls so far have ended. */
  worked: string;
  stop: string;
  /** After the page took its tools back. */
  stopped: string;
  resume: string;
  /** What each call did, by tool name; a name not here shows as it is. */
  tools?: Readonly<Record<string, string | undefined>>;
}

export const WEBMCP_BANNER_LABELS = {
  zh: {
    working: '瀏覽器的助理正在用這一頁',
    worked: '瀏覽器的助理用過這一頁',
    stop: '停止',
    stopped: '已收回這一頁的工具，瀏覽器的助理不能再用。',
    resume: '重新開放',
    tools: { render: '畫了畫面', act: '操作了頁面' },
  },
  en: {
    working: "The browser's agent is using this page",
    worked: "The browser's agent used this page",
    stop: 'Stop',
    stopped:
      "This page's tools are taken back; the browser's agent can no longer use them.",
    resume: 'Offer again',
    tools: { render: 'Drew a view', act: 'Worked the page' },
  },
} as const satisfies Record<'zh' | 'en', WebMcpBannerLabels>;

/**
 * What a browser's own agent is doing on the page, where the reader can see it whether or not
 * the assistant's panel is open: a line while it works, its calls folded into one footprint,
 * and a stop that takes every tool back from it.
 */
export function WebMcpBanner({
  page,
  labels,
}: {
  page: PageWebMcp;
  labels: WebMcpBannerLabels;
}) {
  if (!page.stopped && page.activity.length === 0) return null;
  const running = page.activity.some((call) => call.state === 'running');
  const failed = page.activity.some((call) => call.state === 'failed');
  const line = (tool: string) => labels.tools?.[tool] ?? tool;
  const counts = new Map<string, number>();
  for (const call of page.activity)
    counts.set(line(call.tool), (counts.get(line(call.tool)) ?? 0) + 1);
  const summary = [...counts]
    .map(([text, n]) => (n > 1 ? `${text} ×${n}` : text))
    .join('・');
  const state = page.stopped ? 'stopped' : running ? 'running' : 'idle';

  return (
    <div
      role="status"
      data-webmcp-banner
      data-state={state}
      data-agent-hidden
      className="bg-popover text-popover-foreground border-border fixed bottom-[calc(var(--library-tab-bar,0px)+1rem)] left-1/2 z-50 flex max-w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-xl border px-3 py-2 font-sans text-sm shadow-lg"
    >
      <span
        aria-hidden
        className={`mt-1.5 size-2 shrink-0 rounded-full ${
          page.stopped
            ? 'bg-muted-foreground'
            : running
              ? 'bg-primary motion-safe:animate-pulse'
              : failed
                ? 'bg-destructive'
                : 'bg-success'
        }`}
      />
      {page.stopped ? (
        <p className="min-w-0 flex-1">{labels.stopped}</p>
      ) : (
        <details className="min-w-0 flex-1" open={failed || undefined}>
          <summary className="cursor-pointer list-none">
            <span className="font-medium">
              {running ? labels.working : labels.worked}
            </span>
            <span
              data-webmcp-summary
              className="text-muted-foreground block truncate text-xs"
            >
              {summary}
            </span>
          </summary>
          <ol className="text-muted-foreground mt-1 flex flex-col gap-0.5 text-xs">
            {page.activity.map((call) => (
              <li key={call.id} data-state={call.state}>
                {call.state === 'running'
                  ? '…'
                  : call.state === 'failed'
                    ? '✕'
                    : '✓'}{' '}
                {line(call.tool)}
              </li>
            ))}
          </ol>
        </details>
      )}
      <button
        type="button"
        onClick={page.stopped ? page.resume : page.stop}
        className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2"
      >
        {page.stopped ? labels.resume : labels.stop}
      </button>
    </div>
  );
}
