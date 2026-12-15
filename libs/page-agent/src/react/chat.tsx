import { Button } from '@ui-sdk/react/button';
import { Input } from '@ui-sdk/react/input';
import { getToolName, isToolUIPart } from 'ai';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { type StepState, stepState } from './generation';
import type { usePageAgentChat } from './use-page-agent';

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
        {messages.map((message) => (
          <div key={message.id} data-role={message.role}>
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
            {message.parts.map((part, index) =>
              part.type === 'text' ? (
                <div key={index} data-markdown className="break-words">
                  <Markdown remarkPlugins={[remarkGfm]}>{part.text}</Markdown>
                </div>
              ) : isToolUIPart(part) ? (
                <Step
                  key={part.toolCallId}
                  tool={getToolName(part)}
                  state={states.get(part.toolCallId) ?? stepState(part.state)}
                  time={stepTime(
                    part.toolCallId,
                    states.get(part.toolCallId) ?? stepState(part.state),
                  )}
                >
                  {toolLine(getToolName(part), part)}
                </Step>
              ) : null,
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
        className={`flex gap-2 p-3 ${chat.picked ? '' : 'border-border border-t'}`}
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
