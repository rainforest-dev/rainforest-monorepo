import { useChat } from '@ai-sdk/react';
import type { createAgent } from '@ui-sdk/react/agent';
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai';
import { useEffect, useMemo, useRef, useState } from 'react';

import { NOT_VIEW_DATA, replaceNode, type ViewNode } from '../view/spec';
import type { ConversationStore } from './conversation';
import { generationState } from './generation';
import { sweepPage } from './presence';
import { trimPageReads } from './trim';
import {
  loadParts,
  type PageView,
  type PickedNode,
  type ToolResult,
  type ViewEdit,
} from './view';

export type PageAgentMessage = UIMessage<{
  model?: string;
  /** On the person's message: the id and name of the view node it is about. */
  node?: string;
  nodeName?: string;
  /** On the person's message: the page they wrote it on, unless they took it off. */
  page?: ChatPage;
}>;
/** A page a message was written on: what the chat shows, and the model is told. */
export interface ChatPage {
  title: string;
  path: string;
}
export type PageBridge = ReturnType<typeof createAgent>;
type PageTool = 'snapshot' | 'query' | 'act';

/** The bridge's own tools: the server declares them, and the browser runs them. */
export const PAGE_TOOLS: readonly string[] = ['snapshot', 'query', 'act'];
/** The tool whose input is what the agent made for the page. Named as the server names it. */
export const RENDER_TOOL = 'render';
/** The tool that changes one node of it, as a proposal. Named as the server names it. */
export const RENDER_PATCH_TOOL = 'render_patch';

/** What the person did with a proposed change, by its tool call id. */
export type ProposalAnswers = Readonly<Record<string, 'apply' | 'keep'>>;

/**
 * `sendAutomaticallyWhen` for a page agent: send again only when the browser ran a page tool in
 * the last step. Tools that run on the server already continued there, so a reply that ended
 * after them is finished, and sending it again would only pay for the same answer twice.
 */
export function resendAfterPageTools({
  messages,
}: {
  messages: UIMessage[];
}): boolean {
  if (!lastAssistantMessageIsCompleteWithToolCalls({ messages })) return false;
  const parts = messages.at(-1)?.parts ?? [];
  let start = parts.length - 1;
  while (start >= 0 && parts[start]?.type !== 'step-start') start--;
  return parts
    .slice(start + 1)
    .some(
      (part) => isToolUIPart(part) && PAGE_TOOLS.includes(getToolName(part)),
    );
}

/**
 * The latest thing the agent rendered, with every tool result of the conversation before it.
 * A render the model is still writing comes back as it stands, `phase: 'drawing'`, so the page
 * can draw it as it arrives. One the server sent back to fix comes back `phase: 'refused'` while
 * the reply goes on (`busy`), since the model is fixing it; after that the last good one stands.
 */
export function latestView(
  messages: readonly UIMessage[],
  busy = false,
  answers: ProposalAnswers = {},
): PageView | null {
  const results: ToolResult[] = [];
  let done: PageView | null = null;
  let pending: PageView | null = null;
  for (const message of messages)
    for (const part of message.parts) {
      if (!isToolUIPart(part)) continue;
      const tool = getToolName(part);
      if (tool === RENDER_PATCH_TOOL) {
        const current = done as PageView | null;
        if (!current) continue;
        const input = part.input as
          { id?: unknown; node?: unknown } | undefined;
        const id = typeof input?.id === 'string' ? input.id : null;
        if (!id) continue;
        const { proposal: _, rewriting: __, ...base } = current;
        if (
          part.state === 'input-streaming' ||
          part.state === 'input-available'
        )
          done = { ...base, rewriting: id };
        else if (part.state !== 'output-available') done = base;
        else {
          const node = input?.node as ViewNode;
          const answer = answers[part.toolCallId];
          if (answer === 'apply') {
            const root = replaceNode(current.root, id, node);
            done = root
              ? {
                  ...base,
                  root,
                  nodeData: { ...current.nodeData, [id]: [...results] },
                }
              : base;
          } else
            done =
              answer === 'keep'
                ? base
                : {
                    ...base,
                    proposal: {
                      patch: part.toolCallId,
                      id,
                      node,
                      toolResults: [...results],
                    },
                  };
        }
        continue;
      }
      if (tool === RENDER_TOOL) {
        const input = part.input as
          { title?: unknown; root?: unknown } | undefined;
        const root = input?.root;
        const phase =
          part.state === 'output-available'
            ? 'done'
            : part.state === 'output-error'
              ? 'refused'
              : part.state === 'input-streaming' ||
                  part.state === 'input-available'
                ? 'drawing'
                : null;
        if (!phase || root === null || typeof root !== 'object') continue;
        const view: PageView = {
          id: part.toolCallId,
          title: typeof input?.title === 'string' ? input.title : '',
          root: root as PageView['root'],
          toolResults: [...results],
          phase,
        };
        if (phase === 'done') {
          done = view;
          pending = null;
        } else pending = view;
      } else if (part.state === 'output-available' && !NOT_VIEW_DATA.has(tool))
        results.push({ tool, input: part.input, output: part.output });
    }
  if (pending && (pending.phase === 'drawing' || busy)) return pending;
  // A node rewrite that ended without a change (stopped, timed out) leaves the old one standing.
  if (done?.rewriting && !busy) {
    const { rewriting: _, ...rest } = done;
    return rest;
  }
  return done;
}

export interface PageAgentChatOptions {
  /** The route that serves `GET` (which models answer) and `POST` (one reply). */
  api: string;
  /** The page's ui-sdk bridge, created once in client code. */
  agent: PageBridge;
  /**
   * Where the conversation is kept between pages, created once: the next page load picks it up,
   * with the views closed. Without one, each load starts over.
   */
  conversation?: ConversationStore;
  /** The page the chat is on: each message carries it, unless the person takes it off. */
  page?: ChatPage;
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
export function usePageAgentChat({
  api,
  agent,
  conversation,
  page,
}: PageAgentChatOptions) {
  const models = useAgentModels(api);
  const [tooLong, setTooLong] = useState(false);
  const [limited, setLimited] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  const [answers, setAnswers] = useState<ProposalAnswers>({});
  const [picked, setPicked] = useState<PickedNode | null>(null);
  const [withPage, setWithPage] = useState(true);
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
    regenerate,
  } = useChat<PageAgentMessage>({
    transport,
    sendAutomaticallyWhen: resendAfterPageTools,
    async onToolCall({ toolCall }) {
      if (toolCall.dynamic) return;
      if (!PAGE_TOOLS.includes(toolCall.toolName)) return;
      const tool = toolCall.toolName as PageTool;
      // Reading the page shows as a sweep; working it shows the cursor (the bridge's `allow`).
      if (tool !== 'act') sweepPage();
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

  // Pick up the conversation an earlier page kept; its views stay closed, since they were made
  // for another page. Nothing is sent or kept before the earlier one is read, nor kept mid-reply.
  const [restoring, setRestoring] = useState(Boolean(conversation));
  useEffect(() => {
    if (!conversation) return undefined;
    let live = true;
    void conversation.load().then((saved) => {
      if (!live) return;
      if (saved?.length) {
        const earlier = saved as PageAgentMessage[];
        setMessages(earlier);
        const last = latestView(earlier);
        if (last) setClosed(last.id);
      }
      setRestoring(false);
    });
    return () => {
      live = false;
    };
  }, [conversation, setMessages]);
  useEffect(() => {
    if (conversation && !restoring && !busy) void conversation.save(messages);
  }, [conversation, restoring, messages, busy]);
  const latest = useMemo(
    () => latestView(messages, busy, answers),
    [messages, busy, answers],
  );
  const answer = (choice: 'apply' | 'keep') => {
    const patch = latest?.proposal?.patch;
    if (patch) setAnswers((all) => ({ ...all, [patch]: choice }));
  };
  const view = latest && latest.id !== closed ? latest : null;
  const generation = useMemo(
    () =>
      generationState({
        messages,
        busy,
        view: latest,
        error,
        limited,
        tooLong,
      }),
    [messages, busy, latest, error, limited, tooLong],
  );
  // When the reply began and when each step started and ended, kept from effects and events
  // only: a prerendered page has no clock.
  const timing = useRef({
    since: null as number | null,
    steps: new Map<string, { start: number; end?: number }>(),
  });
  useEffect(() => {
    const now = Date.now();
    if (!busy) timing.current.since = null;
    else timing.current.since ??= now;
    for (const step of generation.steps) {
      const known = timing.current.steps.get(step.id);
      if (!known)
        timing.current.steps.set(
          step.id,
          step.state === 'running' ? { start: now } : { start: now, end: now },
        );
      else if (step.state !== 'running') known.end ??= now;
    }
  }, [busy, generation.steps]);
  const off = models !== null && models.length === 0;
  const retry = () => {
    if (busy || tooLong) return;
    setLimited(false);
    turn.current = new AbortController();
    void regenerate();
  };
  const ready = models !== null && !off && !busy && !tooLong && !restoring;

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
    /** The latest thing the agent rendered, until the reader closes it. */
    view,
    /** Where the agent is with what it makes: what the chat's progress and the motion read. */
    generation,
    /** When the reply and each of its steps began and ended (`Date.now()`), once seen. */
    timing: timing.current,
    closeView() {
      if (latest) setClosed(latest.id);
    },
    /** The node the person picked to talk about; the next message goes out about it. */
    picked,
    /** The page the chat is on now, whether or not the next message carries it. */
    here: page ?? null,
    /** The page the next message goes out from, until the person takes it off. */
    page: page && withPage ? page : null,
    /** Sends the next message without the page; it comes back after that message. */
    dropPage: () => setWithPage(false),
    /** Changing one part of the view: picking it, and answering a proposed change. */
    edit: {
      picked,
      pick: setPicked,
      apply: () => answer('apply'),
      keep: () => answer('keep'),
      stage: generation.stage,
      retry: () => retry(),
    } satisfies ViewEdit,
    error: tooLong || limited ? undefined : error,
    send(text: string) {
      const trimmed = text.trim();
      if (!trimmed || !ready) return false;
      turn.current = new AbortController();
      // The reply may draw a view: have its parts ready by the time it starts.
      void loadParts();
      const about = {
        ...(picked && { node: picked.id, nodeName: picked.name }),
        ...(page && withPage && { page }),
      };
      void sendMessage({
        text: trimmed,
        ...(Object.keys(about).length > 0 && { metadata: about }),
      });
      setPicked(null);
      setWithPage(true);
      return true;
    },
    /** Asks for the last reply again, after it failed. */
    retry,
    stop() {
      turn.current.abort();
      void stop();
    },
    reset() {
      setMessages([]);
      setTooLong(false);
      setLimited(false);
      setClosed(null);
      setAnswers({});
      setPicked(null);
      setWithPage(true);
      void conversation?.clear();
    },
  };
}
