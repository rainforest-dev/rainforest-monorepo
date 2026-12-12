'use client';

import { useChat } from '@ai-sdk/react';
import { useLibraryT } from '@rainforest-dev/library-shell';
import { Button } from '@ui-sdk/react/button';
import { Input } from '@ui-sdk/react/input';
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { HALL_NAMESPACE } from '@/locales';

import { agent } from './agent';

type DeskMessage = UIMessage<{ model?: string }>;
type PageTool = 'snapshot' | 'query' | 'act';

const PAGE_TOOLS: readonly string[] = ['snapshot', 'query', 'act'];
const SERVER_TOOLS: readonly string[] = ['search_library'];

const BUTTON =
  'focus-visible:outline-ring h-9 shrink-0 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 data-disabled:opacity-50';

/** Which models answer, first to last; `null` until the server has said. */
function useAgentModels(): string[] | null {
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/agent', { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { models: [] }))
      .then((body: { models?: unknown }) =>
        setModels(
          Array.isArray(body.models)
            ? body.models.filter((m): m is string => typeof m === 'string')
            : [],
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setModels([]);
      });
    return () => controller.abort();
  }, []);
  return models;
}

/**
 * The desk's assistant. The model runs on the server; each page tool it calls runs here on the
 * bridge, and the result goes back with the next request. Its own controls are hidden from the
 * bridge, so the assistant cannot type into its own box.
 */
export function DeskChat() {
  const t = useLibraryT(HALL_NAMESPACE);
  const models = useAgentModels();
  const [input, setInput] = useState('');
  const turn = useRef(new AbortController());
  const log = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, addToolOutput, stop, status, error } =
    useChat<DeskMessage>({
      transport: new DefaultChatTransport({ api: '/api/agent' }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      async onToolCall({ toolCall }) {
        if (toolCall.dynamic || !PAGE_TOOLS.includes(toolCall.toolName)) return;
        const tool = toolCall.toolName as PageTool;
        try {
          const output =
            tool === 'act'
              ? await agent.act(toolCall.input as never, {
                  signal: turn.current.signal,
                })
              : await agent[tool](toolCall.input as never);
          void addToolOutput({ tool, toolCallId: toolCall.toolCallId, output });
        } catch (cause) {
          void addToolOutput({
            tool,
            toolCallId: toolCall.toolCallId,
            state: 'output-error',
            errorText: cause instanceof Error ? cause.message : String(cause),
          });
        }
      },
    });

  const busy = status === 'submitted' || status === 'streaming';
  const off = models !== null && models.length === 0;

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, status]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || off) return;
    turn.current = new AbortController();
    void sendMessage({ text: trimmed });
    setInput('');
  };

  const toolLine = (
    name: string,
    part: { state: string; output?: unknown },
  ) => {
    if (part.state === 'output-error') return t('desk.chat.tools.failed');
    if (name === 'act' && part.state === 'output-available')
      return (part.output as { ok?: boolean } | null)?.ok === false
        ? t('desk.chat.tools.actFailed')
        : t('desk.chat.tools.act');
    return PAGE_TOOLS.includes(name) || SERVER_TOOLS.includes(name)
      ? t(`desk.chat.tools.${name}`)
      : name;
  };

  return (
    <aside
      aria-label={t('desk.chat.title')}
      data-agent-hidden
      className="border-border bg-card text-card-foreground flex max-h-[34rem] min-h-80 flex-col rounded-xl border"
    >
      <h2 className="border-border border-b px-4 py-3 text-sm font-semibold">
        {t('desk.chat.title')}
      </h2>
      <div
        ref={log}
        role="log"
        aria-label={t('desk.chat.title')}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 text-sm"
      >
        {off ? (
          <p className="text-muted-foreground">{t('desk.chat.off')}</p>
        ) : messages.length === 0 ? (
          <>
            <p className="text-muted-foreground">{t('desk.chat.intro')}</p>
            <ul className="flex flex-col items-start gap-1.5">
              {(
                t('desk.chat.suggestions', { returnObjects: true }) as string[]
              ).map((text) => (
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
              {t(
                message.role === 'user'
                  ? 'desk.chat.you'
                  : 'desk.chat.assistant',
              )}
            </p>
            {message.parts.map((part, index) =>
              part.type === 'text' ? (
                <p key={index} className="whitespace-pre-wrap break-words">
                  {part.text}
                </p>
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
                {t('desk.chat.answeredBy', { model: message.metadata.model })}
              </p>
            )}
          </div>
        ))}
        {busy && (
          <p role="status" className="text-muted-foreground text-xs">
            {t('desk.chat.working')}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {t('desk.chat.error')}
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
          aria-label={t('desk.chat.ask')}
          placeholder={t('desk.chat.ask')}
          autoComplete="off"
          className="border-input bg-background focus-visible:outline-ring h-9 min-w-0 flex-1 rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
          value={input}
          onValueChange={setInput}
          disabled={off}
        />
        {busy ? (
          <Button
            className={`${BUTTON} border-input border`}
            onClick={() => {
              turn.current.abort();
              void stop();
            }}
          >
            {t('desk.chat.stop')}
          </Button>
        ) : (
          <Button
            type="submit"
            className={`${BUTTON} bg-primary text-primary-foreground`}
            disabled={off || models === null || !input.trim()}
          >
            {t('desk.chat.send')}
          </Button>
        )}
      </form>
    </aside>
  );
}
