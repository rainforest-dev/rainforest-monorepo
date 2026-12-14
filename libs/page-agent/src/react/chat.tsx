import { Button } from '@ui-sdk/react/button';
import { Input } from '@ui-sdk/react/input';
import { getToolName, isToolUIPart } from 'ai';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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
  answeredBy: (model: string) => string;
  /** One line per tool name, shown when the agent used it; `actFailed` for a refused `act`. */
  tools: Readonly<Record<string, string | undefined>>;
  toolFailed: string;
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
  const { messages, models, off, busy, tooLong, limited, error } = chat;
  const [input, setInput] = useState('');
  const log = useRef<HTMLDivElement>(null);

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
            {message.parts.map((part, index) =>
              part.type === 'text' ? (
                <div key={index} data-markdown className="break-words">
                  <Markdown remarkPlugins={[remarkGfm]}>{part.text}</Markdown>
                </div>
              ) : isToolUIPart(part) ? (
                <p
                  key={part.toolCallId}
                  data-tool={getToolName(part)}
                  className="text-muted-foreground border-border my-1 border-l-2 pl-2 text-xs"
                >
                  {toolLine(getToolName(part), part)}
                </p>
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
          <p role="status" className="text-muted-foreground text-xs">
            {labels.working}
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
          <p role="alert" className="text-destructive">
            {labels.error}
          </p>
        )}
      </div>
      <form
        className="border-border flex gap-2 border-t p-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send(input);
        }}
      >
        <Input
          aria-label={labels.ask}
          placeholder={labels.ask}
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
