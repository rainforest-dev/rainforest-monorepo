import { useChat } from '@ai-sdk/react';
import type { createAgent } from '@ui-sdk/react/agent';
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai';
import { useEffect, useMemo, useRef, useState } from 'react';

import { checkView, type PageView } from '../view/catalog';
import { trimPageReads } from './trim';

export type PageAgentMessage = UIMessage<{ model?: string }>;
export type PageBridge = ReturnType<typeof createAgent>;
type PageTool = 'snapshot' | 'query' | 'act';

/** The bridge's own tools: the server declares them, and the browser runs them. */
export const PAGE_TOOLS: readonly string[] = ['snapshot', 'query', 'act'];
/** The tool that hands the page a generated view. */
export const VIEW_TOOL = 'show_view';

/**
 * `useChat`'s `sendAutomaticallyWhen` for a page agent: send again only when the browser ran a
 * page tool in the last step, so a reply the server cut off at its step cap does not restart.
 */
export function resendAfterPageTools({
  messages,
}: {
  messages: UIMessage[];
}): boolean {
  if (!lastAssistantMessageIsCompleteWithToolCalls({ messages })) return false;
  const parts = messages[messages.length - 1]?.parts ?? [];
  for (let index = parts.length - 1; index >= 0; index--) {
    const { type } = parts[index];
    if (type === 'step-start') return false;
    if (PAGE_TOOLS.some((name) => type === `tool-${name}`)) return true;
  }
  return false;
}

function latestView(
  messages: readonly UIMessage[],
): { id: string; view: PageView } | null {
  for (const message of [...messages].reverse())
    for (const part of [...message.parts].reverse()) {
      if (part.type !== `tool-${VIEW_TOOL}`) continue;
      const call = part as {
        state?: string;
        input?: unknown;
        toolCallId: string;
      };
      if (call.state !== 'output-available') continue;
      const checked = checkView(call.input);
      return checked.ok ? { id: call.toolCallId, view: checked.view } : null;
    }
  return null;
}

export interface PageAgentChatOptions {
  /** The route that serves `GET` (which models answer) and `POST` (one reply). */
  api: string;
  /** The page's ui-sdk bridge, created once in client code. */
  agent: PageBridge;
}

/** Which models answer at `api`, first to last; `null` until the server has said. */
function useAgentModels(api: string): string[] | null {
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(api, { cache: 'no-store', signal: controller.signal })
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
  }, [api]);
  return models;
}

/**
 * A chat with a page agent. The model runs on the server behind `api`; each page tool it calls
 * runs here on the bridge, and the result goes back with the next request.
 */
export function usePageAgentChat({ api, agent }: PageAgentChatOptions) {
  const models = useAgentModels(api);
  const [tooLong, setTooLong] = useState(false);
  const [limited, setLimited] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  const turn = useRef(new AbortController());

  const transport = useMemo(
    () =>
      new DefaultChatTransport<PageAgentMessage>({
        api,
        prepareSendMessagesRequest: ({ messages, body }) => ({
          body: { ...body, messages: trimPageReads(messages) },
        }),
        fetch: async (input, init) => {
          const response = await fetch(input, init);
          if (response.status === 413) setTooLong(true);
          setLimited(response.status === 429);
          return response;
        },
      }),
    [api],
  );

  const {
    messages,
    sendMessage,
    addToolOutput,
    setMessages,
    stop,
    status,
    error,
  } = useChat<PageAgentMessage>({
    transport,
    sendAutomaticallyWhen: resendAfterPageTools,
    async onToolCall({ toolCall }) {
      if (toolCall.dynamic) return;
      if (!PAGE_TOOLS.includes(toolCall.toolName)) return;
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

  const latest = useMemo(() => latestView(messages), [messages]);
  const view = latest && latest.id !== closed ? latest.view : null;

  const busy = status === 'submitted' || status === 'streaming';
  const off = models !== null && models.length === 0;
  const ready = models !== null && !off && !busy && !tooLong;

  return {
    messages,
    /** `null` until the server has answered; empty when no model is configured. */
    models,
    off,
    busy,
    ready,
    /** The conversation outgrew the server's cap; only `reset` gets it going again. */
    tooLong,
    /** The server refused the last request as one too many; a later one may pass. */
    limited,
    /** The latest view the agent generated, until the reader closes it. */
    view,
    closeView() {
      if (latest) setClosed(latest.id);
    },
    error: tooLong || limited ? undefined : error,
    send(text: string) {
      const trimmed = text.trim();
      if (!trimmed || !ready) return false;
      turn.current = new AbortController();
      void sendMessage({ text: trimmed });
      return true;
    },
    stop() {
      turn.current.abort();
      void stop();
    },
    reset() {
      setMessages([]);
      setTooLong(false);
      setLimited(false);
      setClosed(null);
    },
  };
}
