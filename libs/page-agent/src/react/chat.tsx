import { Button } from '@ui-sdk/react/button';
import { Input } from '@ui-sdk/react/input';
import { getToolName, isToolUIPart } from 'ai';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { type StepState, stepState } from './generation';
import type { PageAgentMessage, usePageAgentChat } from './use-page-agent';

/** Every string the chat panel shows, in the page's language. */
export interface PageAgentChatLabels {
  title: string;
  intro: string;
  /** Requests offered as buttons before the first message. */
  suggestions: readonly string[];
  ask: string;
  send: string;
  stop: string;
  off: string;
  error: string;
  tooLong: string;
  /** Shown when the server answers 429. Falls back to `error`. */
  limited?: string;
  newChat: string;
  you: string;
  assistant: string;
  working: string;
  /** The box's placeholder while a reply is on its way: the next question can be written. */
  draft?: string;
  /** Before the name of the view part a message is about, as in "Only: Daily totals". */
  about?: string;
  /** Takes the picked part off the next message. */
  unpick?: string;
  /** Asks for a failed reply again. */
  retry?: string;
  /** On a run of steps that drew a view: takes the reader to it. */
  showView?: string;
  /** The line where a conversation moves to another page, as in "On: Books". */
  onPage?: (title: string) => string;
  /** Before the page's name on the chip the next message carries, as in "This page: Books". */
  thisPage?: string;
  /** Takes the page off the next message. */
  dropPage?: string;
  answeredBy: (model: string) => string;
  /** One line per tool name, shown when the agent used it; `actFailed` for a refused `act`. */
  tools: Readonly<Record<string, string | undefined>>;
  toolFailed: string;
}

/** `m:ss` of a span of milliseconds. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The time now, ticking each second while `running`. */
function useNow(running: boolean): number {
  // Read in an effect, never while rendering: a prerendered page has no clock.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const BUTTON =
  'focus-visible:outline-ring h-9 shrink-0 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 data-disabled:opacity-50';

/**
 * The chat panel of a page agent. Its own controls are hidden from the bridge, so the agent
 * cannot type into its own box.
 */
export function PageAgentChat({
  chat,
  labels,
  className = '',
}: {
  chat: ReturnType<typeof usePageAgentChat>;
  labels: PageAgentChatLabels;
  className?: string;
}) {
  const { messages, models, off, busy, tooLong, limited, error, generation } =
    chat;
  const [input, setInput] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const now = useNow(busy);
  // The generation state says where each step is; its timing says how long each took, so a
  // wait reads as work, not as a stall.
  const states = new Map(generation.steps.map((step) => [step.id, step.state]));
  const stepTime = (id: string, state: StepState) => {
    const step = chat.timing.steps.get(id);
    if (!step) return null;
    const spent = (step.end ?? Math.max(now, step.start)) - step.start;
    return state === 'running' || spent >= 1000 ? clock(spent) : null;
  };
  const since = chat.timing.since;
  // How long a run of steps took, first start to last end (or now, while one runs).
  const footprintTime = (parts: readonly { toolCallId: string }[]) => {
    const times = parts
      .map((part) => chat.timing.steps.get(part.toolCallId))
      .filter((time) => time !== undefined);
    if (times.length === 0) return null;
    const start = Math.min(...times.map((time) => time.start));
    const running = times.some((time) => time.end === undefined);
    const end = running
      ? Math.max(now, start)
      : Math.max(...times.map((time) => time.end!));
    return running || end - start >= 1000 ? clock(end - start) : null;
  };

  // Where the conversation moved to another page: before the first message written there, and
  // at the end when this page is not where the last one was written.
  const pageTurns = new Set<number>();
  let lastPath: string | undefined;
  messages.forEach((message, index) => {
    const path = message.metadata?.page?.path;
    if (message.role !== 'user' || !path) return;
    if (lastPath !== undefined && path !== lastPath) pageTurns.add(index);
    lastPath = path;
  });
  const here = chat.here ?? null;

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, busy]);

  const send = (text: string) => {
    if (chat.send(text)) setInput('');
  };

  const toolLine = (
    name: string,
    part: { state: string; output?: unknown },
  ) => {
    if (part.state === 'output-error') return labels.toolFailed;
    if (name === 'act' && part.state === 'output-available')
      return (part.output as { ok?: boolean } | null)?.ok === false
        ? (labels.tools.actFailed ?? labels.toolFailed)
        : (labels.tools.act ?? name);
    return labels.tools[name] ?? name;
  };

  return (
    <aside
      aria-label={labels.title}
      data-page-agent-chat
      data-agent-hidden
      className={`border-border bg-card text-card-foreground flex max-h-[34rem] min-h-80 flex-col rounded-xl border ${className}`}
    >
      <h2 className="border-border border-b px-4 py-3 text-sm font-semibold">
        {labels.title}
      </h2>
      <div
        ref={log}
        role="log"
        aria-label={labels.title}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 text-sm"
      >
        {off ? (
          <p className="text-muted-foreground">{labels.off}</p>
        ) : messages.length === 0 ? (
          <>
            <p className="text-muted-foreground">{labels.intro}</p>
            <ul className="flex flex-col items-start gap-1.5">
              {labels.suggestions.map((text) => (
                <li key={text}>
                  <Button
                    className="border-border hover:bg-accent focus-visible:outline-ring rounded-full border px-3 py-1 text-left text-xs focus-visible:outline-2"
                    disabled={models === null}
                    onClick={() => send(text)}
                  >
                    {text}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {messages.map((message, index) => (
          <div key={message.id} data-role={message.role}>
            {pageTurns.has(index) && (
              <PageDivider
                title={message.metadata!.page!.title}
                label={labels.onPage}
              />
            )}
            <p className="text-muted-foreground mb-0.5 text-xs font-medium">
              {message.role === 'user' ? labels.you : labels.assistant}
            </p>
            {message.metadata?.nodeName && (
              <p data-about className="mb-1">
                <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs font-medium">
                  {labels.about ?? '→'} {message.metadata.nodeName}
                </span>
              </p>
            )}
            {segments(message.parts).map((segment, index) =>
              segment.kind === 'text' ? (
                <div key={index} data-markdown className="break-words">
                  <Markdown remarkPlugins={[remarkGfm]}>
                    {segment.text}
                  </Markdown>
                </div>
              ) : (
                <Footprint
                  key={segment.steps[0]!.toolCallId}
                  steps={segment.steps.map((part) => {
                    const state =
                      states.get(part.toolCallId) ?? stepState(part.state);
                    return {
                      id: part.toolCallId,
                      tool: getToolName(part),
                      state,
                      line: toolLine(getToolName(part), part),
                      time: stepTime(part.toolCallId, state),
                    };
                  })}
                  span={footprintTime(segment.steps)}
                  showView={labels.showView}
                />
              ),
            )}
            {message.metadata?.model && (
              <p
                className="text-muted-foreground mt-1 text-xs"
                data-answered-by
              >
                {labels.answeredBy(message.metadata.model)}
              </p>
            )}
          </div>
        ))}
        {here && lastPath && lastPath !== here.path && (
          <PageDivider title={here.title} label={labels.onPage} />
        )}
        {busy && (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 text-xs"
          >
            <span
              aria-hidden
              className="bg-primary size-1.5 rounded-full motion-safe:animate-pulse"
            />
            {labels.working}
            <span data-waited className="tabular-nums">
              {clock(since === null ? 0 : Math.max(now, since) - since)}
            </span>
          </p>
        )}
        {tooLong && (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p>{labels.tooLong}</p>
            <Button
              className={`${BUTTON} border-input border`}
              onClick={() => chat.reset()}
            >
              {labels.newChat}
            </Button>
          </div>
        )}
        {limited && !busy && (
          <p role="alert" className="text-destructive">
            {labels.limited ?? labels.error}
          </p>
        )}
        {error && (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="text-destructive">{labels.error}</p>
            {labels.retry && (
              <Button
                className={`${BUTTON} border-input border`}
                onClick={() => chat.retry()}
              >
                {labels.retry}
              </Button>
            )}
          </div>
        )}
      </div>
      {chat.page && (
        <p
          data-page-chip
          className="border-border flex items-center gap-2 border-t px-3 pt-2 text-xs"
        >
          <span className="bg-muted text-muted-foreground min-w-0 truncate rounded-full px-2 py-0.5 font-medium">
            {labels.thisPage ?? '↳'} {chat.page.title}
          </span>
          <button
            type="button"
            aria-label={labels.dropPage ?? 'Leave the page out'}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => chat.dropPage()}
          >
            ✕
          </button>
        </p>
      )}
      {chat.picked && (
        <p
          data-picked
          className="border-border flex items-center gap-2 border-t px-3 pt-2 text-xs"
        >
          <span className="bg-primary/10 text-primary min-w-0 truncate rounded-full px-2 py-0.5 font-medium">
            {labels.about ?? '→'} {chat.picked.name}
          </span>
          <button
            type="button"
            aria-label={labels.unpick ?? 'Clear'}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => chat.edit.pick(null)}
          >
            ✕
          </button>
        </p>
      )}
      <form
        className={`flex gap-2 p-3 ${chat.picked || chat.page ? '' : 'border-border border-t'}`}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send(input);
        }}
      >
        <Input
          aria-label={labels.ask}
          placeholder={busy ? (labels.draft ?? labels.ask) : labels.ask}
          autoComplete="off"
          className="border-input bg-background focus-visible:outline-ring h-9 min-w-0 flex-1 rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
          value={input}
          onValueChange={setInput}
          disabled={off || tooLong}
        />
        {busy ? (
          <Button
            className={`${BUTTON} border-input border`}
            onClick={() => chat.stop()}
          >
            {labels.stop}
          </Button>
        ) : (
          <Button
            type="submit"
            className={`${BUTTON} bg-primary text-primary-foreground`}
            disabled={!chat.ready || !input.trim()}
          >
            {labels.send}
          </Button>
        )}
      </form>
    </aside>
  );
}

/** One tool the agent used: a tick once done, a pulsing dot while it runs, and its time. */
function Step({
  tool,
  state,
  time,
  children,
}: {
  tool: string;
  state: StepState;
  time: string | null;
  children: string;
}) {
  return (
    <p
      data-step={state}
      className="text-muted-foreground my-1 flex items-center gap-2 text-xs"
    >
      <span
        aria-hidden
        className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-[0.6rem] leading-none ${
          state === 'done'
            ? 'bg-success/15 text-success'
            : state === 'failed'
              ? 'bg-destructive/15 text-destructive'
              : 'border-primary border motion-safe:animate-pulse'
        }`}
      >
        {state === 'done' ? '✓' : state === 'failed' ? '✕' : ''}
      </span>
      <span data-tool={tool} className="min-w-0 flex-1">
        {children}
      </span>
      {time && (
        <span data-step-time className="tabular-nums opacity-70">
          {time}
        </span>
      )}
    </p>
  );
}

type MessagePart = PageAgentMessage['parts'][number];
type ToolPart = Extract<MessagePart, { toolCallId: string }>;

/** A message as text and runs of tool calls: each run is drawn as one footprint line. */
function segments(
  parts: readonly MessagePart[],
): ({ kind: 'text'; text: string } | { kind: 'steps'; steps: ToolPart[] })[] {
  const out: (
    { kind: 'text'; text: string } | { kind: 'steps'; steps: ToolPart[] }
  )[] = [];
  for (const part of parts) {
    if (part.type === 'text') out.push({ kind: 'text', text: part.text });
    else if (isToolUIPart(part)) {
      const last = out.at(-1);
      if (last?.kind === 'steps') last.steps.push(part as ToolPart);
      else out.push({ kind: 'steps', steps: [part as ToolPart] });
    }
  }
  return out;
}

const VIEW_TOOLS = new Set(['render', 'render_patch']);

/**
 * A run of tool calls as one line of footprints, what the agent did and for how long, opened to
 * each step on demand, and opened by itself when a step failed.
 */
function Footprint({
  steps,
  span,
  showView,
}: {
  steps: {
    id: string;
    tool: string;
    state: StepState;
    line: string;
    time: string | null;
  }[];
  span: string | null;
  showView?: string;
}) {
  const failed = steps.some((step) => step.state === 'failed');
  const running = steps.some((step) => step.state === 'running');
  const counts = new Map<string, number>();
  for (const step of steps)
    counts.set(step.line, (counts.get(step.line) ?? 0) + 1);
  const summary = [...counts]
    .map(([line, n]) => (n > 1 ? `${line} ×${n}` : line))
    .join('・');
  const drew = steps.some(
    (step) => VIEW_TOOLS.has(step.tool) && step.state === 'done',
  );
  return (
    <>
      <details
        data-footprint
        data-state={failed ? 'failed' : running ? 'running' : 'done'}
        open={failed || undefined}
        className="group my-1"
      >
        <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-2 text-xs">
          <span
            aria-hidden
            className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-[0.6rem] leading-none ${
              failed
                ? 'bg-destructive/15 text-destructive'
                : running
                  ? 'border-primary border motion-safe:animate-pulse'
                  : 'bg-success/15 text-success'
            }`}
          >
            {failed ? '✕' : running ? '' : '✓'}
          </span>
          <span data-footprint-summary className="min-w-0 flex-1 truncate">
            {summary}
          </span>
          {span && <span className="tabular-nums opacity-70">{span}</span>}
          <span aria-hidden className="opacity-60 group-open:rotate-90">
            ›
          </span>
        </summary>
        <div className="border-border ml-1.5 mt-1 border-l pl-3">
          {steps.map((step) => (
            <Step
              key={step.id}
              tool={step.tool}
              state={step.state}
              time={step.time}
            >
              {step.line}
            </Step>
          ))}
        </div>
      </details>
      {drew && showView && (
        <button
          type="button"
          data-show-view
          className="border-border hover:bg-accent mb-1 rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            const view = document.querySelector<HTMLElement>(
              '[data-generated-view]',
            );
            view?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            view?.focus({ preventScroll: true });
          }}
        >
          {showView}
        </button>
      )}
    </>
  );
}

/** The line where the conversation moves to another page. */
function PageDivider({
  title,
  label,
}: {
  title: string;
  label?: (title: string) => string;
}) {
  return (
    <p
      data-page-divider
      className="text-muted-foreground before:bg-current/20 after:bg-current/20 my-2 flex items-center gap-2 text-xs before:h-px before:flex-1 after:h-px after:flex-1"
    >
      {typeof label === 'function' ? label(title) : title}
    </p>
  );
}
