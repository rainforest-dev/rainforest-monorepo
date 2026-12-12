import { useChat } from '@ai-sdk/react';
import {
  GeneratedView,
  PAGE_TOOLS,
  runPageTool,
} from '@rainforest-dev/page-agent/react';
import {
  readView,
  RENDER_VIEW,
  type RenderViewInput,
} from '@rainforest-dev/page-agent/view';
import { Button, Input } from '@rainforest-dev/rainforest-react';
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';

import { agent } from './agent';
import type { AssistantLabels } from './labels';

type SiteMessage = UIMessage<{ model?: string }>;

interface ToolPart {
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');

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

function shownView(part: ToolPart): RenderViewInput | null {
  if (part.state !== 'output-available') return null;
  if ((part.output as { ok?: boolean } | null)?.ok !== true) return null;
  const read = readView(part.input);
  return read.ok ? read.view : null;
}

export interface SiteAssistantProps {
  lang: 'en' | 'zh';
  labels: AssistantLabels;
}

export function SiteAssistant({ lang, labels }: SiteAssistantProps) {
  const models = useAgentModels();
  const [input, setInput] = useState('');
  const [pinned, setPinned] = useState<string | null>(null);
  const turn = useRef(new AbortController());
  const log = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, addToolOutput, stop, status, error } =
    useChat<SiteMessage>({
      transport: new DefaultChatTransport({ api: `/api/agent?lang=${lang}` }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      async onToolCall({ toolCall }) {
        if (toolCall.dynamic || !PAGE_TOOLS.includes(toolCall.toolName)) return;
        const outcome = await runPageTool(
          agent,
          toolCall.toolName,
          toolCall.input,
          turn.current.signal,
        );
        void addToolOutput({
          tool: toolCall.toolName,
          toolCallId: toolCall.toolCallId,
          ...outcome,
        } as Parameters<typeof addToolOutput>[0]);
      },
    });

  const views = useMemo(() => {
    const found: { id: string; view: RenderViewInput }[] = [];
    for (const message of messages)
      for (const part of message.parts)
        if (isToolUIPart(part) && getToolName(part) === RENDER_VIEW) {
          const view = shownView(part as ToolPart);
          if (view) found.push({ id: part.toolCallId, view });
        }
    return found;
  }, [messages]);

  const current =
    views.find(({ id }) => id === pinned) ?? views[views.length - 1] ?? null;

  const busy = status === 'submitted' || status === 'streaming';
  const off = models !== null && models.length === 0;
  const tooMany = error?.message.includes('too many') ?? false;

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, status]);

  useEffect(() => {
    setPinned(null);
  }, [views.length]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || off) return;
    turn.current = new AbortController();
    void sendMessage({ text: trimmed });
    setInput('');
  };

  const toolLine = (name: string, part: ToolPart) => {
    if (name === RENDER_VIEW) {
      if (part.state === 'output-error') return labels.tools.renderViewFailed;
      const view = shownView(part);
      if (view) return fill(labels.shown, { title: view.title });
      return part.state === 'output-available'
        ? labels.tools.renderViewFailed
        : labels.tools.renderView;
    }
    if (part.state === 'output-error') return labels.tools.failed;
    if (name === 'act' && part.state === 'output-available')
      return (part.output as { ok?: boolean } | null)?.ok === false
        ? labels.tools.actFailed
        : labels.tools.act;
    if (name === 'snapshot') return labels.tools.snapshot;
    if (name === 'query') return labels.tools.query;
    return labels.tools.lookup;
  };

  return (
    <div className="grid min-h-[70vh] gap-6 font-sans lg:grid-cols-[minmax(0,1fr)_26rem]">
      <section
        aria-label={labels.canvas}
        className="border-border bg-background flex min-w-0 flex-col gap-4 rounded-2xl border p-5"
      >
        {current ? (
          <>
            <h2 className="text-xl font-semibold">{current.view.title}</h2>
            <GeneratedView key={current.id} spec={current.view.spec} />
          </>
        ) : (
          <p className="text-muted-foreground m-auto max-w-sm text-center text-sm">
            {labels.canvasEmpty}
          </p>
        )}
      </section>

      <aside
        aria-label={labels.chat}
        data-agent-hidden
        className="border-border bg-card text-card-foreground flex max-h-[80vh] min-h-96 flex-col rounded-2xl border lg:sticky lg:top-20"
      >
        <h2 className="border-border border-b px-4 py-3 text-sm font-semibold">
          {labels.chat}
        </h2>
        <div
          ref={log}
          role="log"
          aria-label={labels.chat}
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
                      variant="outline"
                      size="sm"
                      className="h-auto whitespace-normal rounded-full py-1 text-left text-xs"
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
              {message.parts.map((part, index) => {
                if (part.type === 'text')
                  return (
                    <p key={index} className="whitespace-pre-wrap break-words">
                      {part.text}
                    </p>
                  );
                if (!isToolUIPart(part)) return null;
                const name = getToolName(part);
                const tool = part as ToolPart;
                const view = name === RENDER_VIEW ? shownView(tool) : null;
                return (
                  <p
                    key={tool.toolCallId}
                    data-tool={name}
                    className="text-muted-foreground border-border my-1 flex flex-wrap items-center gap-x-2 border-l-2 pl-2 text-xs"
                  >
                    {toolLine(name, tool)}
                    {view && current?.id !== tool.toolCallId && (
                      <Button
                        variant="link"
                        size="xs"
                        className="h-auto p-0 text-xs"
                        onClick={() => setPinned(tool.toolCallId)}
                      >
                        {labels.showAgain}
                      </Button>
                    )}
                  </p>
                );
              })}
              {message.metadata?.model && (
                <p
                  className="text-muted-foreground mt-1 text-xs"
                  data-answered-by
                >
                  {fill(labels.answeredBy, { model: message.metadata.model })}
                </p>
              )}
            </div>
          ))}
          {busy && (
            <p role="status" className="text-muted-foreground text-xs">
              {labels.working}
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {tooMany ? labels.busy : labels.error}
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
            className="h-9"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={off}
          />
          {busy ? (
            <Button
              type="button"
              variant="outline"
              className="h-9"
              onClick={() => {
                turn.current.abort();
                void stop();
              }}
            >
              {labels.stop}
            </Button>
          ) : (
            <Button
              type="submit"
              className="h-9"
              disabled={off || models === null || !input.trim()}
            >
              {labels.send}
            </Button>
          )}
        </form>
      </aside>
    </div>
  );
}
