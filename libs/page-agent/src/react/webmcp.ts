import { type createAgent, registerTools } from '@ui-sdk/react/agent';
import { useCallback, useEffect, useRef, useState } from 'react';

import { renderGuide } from '../view/render-guide';
import { checkViewSpec, type ViewNode } from '../view/spec';
import type { PageView, ToolResult } from './view';

/** A tool as the page registers it with the browser's WebMCP. */
export interface WebMcpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    untrustedContentHint?: boolean;
    consequentialHint?: boolean;
  };
  execute: (input: Record<string, unknown>) => Promise<unknown> | unknown;
}

type ModelContext = {
  // A Promise since Chrome 151; earlier builds returned undefined.
  registerTool: (tool: WebMcpTool, options: { signal: AbortSignal }) => unknown;
};

/**
 * The browser's WebMCP entry point: `document.modelContext`, or `navigator.modelContext` on the
 * builds (Chrome 148 to 151) that still had it there. Undefined where the browser has none.
 */
export function modelContext(): ModelContext | undefined {
  if (typeof document === 'undefined') return undefined;
  const context =
    (document as Document & { modelContext?: ModelContext }).modelContext ??
    (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  return context?.registerTool ? context : undefined;
}

/**
 * Offers tools to the browser's own agent. WebMCP has no unregister: aborting the signal the
 * tools were registered with removes them, so this returns that abort. A tool the browser
 * refuses (a name already taken) is logged and left out, never thrown into the page.
 */
export function registerWebMcpTools(tools: readonly WebMcpTool[]): () => void {
  const context = modelContext();
  if (!context) return () => undefined;
  const controller = new AbortController();
  for (const tool of tools) {
    const refused = (cause: unknown) => {
      if (!controller.signal.aborted)
        console.warn(`WebMCP: could not register ${tool.name}`, cause);
    };
    try {
      const pending = context.registerTool(tool, { signal: controller.signal });
      if (pending instanceof Promise) pending.catch(refused);
    } catch (cause) {
      refused(cause);
    }
  }
  return () => controller.abort();
}

/** How many answered calls the page keeps for `$data`: the latest ones. */
export const PAGE_LOG_SIZE = 50;

const RENDER_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short name for what you made.' },
    root: {
      type: 'object',
      description:
        'The root node as a JSON object { type, props, children }, never a JSON string.',
      properties: { type: { type: 'string' } },
      required: ['type'],
    },
    data: {
      description:
        'Optional data from elsewhere for this view; "$data": "/-1/output" reads it.',
    },
  },
  required: ['title', 'root'],
} as const;

/** One call a browser's agent made on the page, for the footprints the page shows. */
export interface WebMcpCall {
  id: number;
  tool: string;
  state: 'running' | 'done' | 'failed';
  start: number;
  end?: number;
}

/** How many of the browser agent's calls the page keeps to show. */
export const PAGE_ACTIVITY_SIZE = 30;

/**
 * What `usePageWebMcp` gives the page: the view a browser's agent drew and a way to close it,
 * what that agent has done here, and a stop that takes every tool back from it.
 */
export interface PageWebMcp {
  view: PageView | null;
  closeView: () => void;
  /** The browser agent's calls on this page, oldest first. */
  activity: readonly WebMcpCall[];
  /** The page has taken its tools back; `resume` offers them again. */
  stopped: boolean;
  stop: () => void;
  resume: () => void;
}

/**
 * Lets a browser's own agent draw on the page over WebMCP, with no model on the server: it
 * registers `render` (the same tree the page's assistant draws, checked the same way) and,
 * with `toolsApi`, every tool that route lists, `ui_sdk_docs` among them. Each answered call
 * joins the page's result log, so a render's `$data` pointers read real tool results rather
 * than numbers the agent copied.
 */
export function usePageWebMcp({
  toolsApi,
  bridge,
}: {
  toolsApi?: string;
  /** The page's ui-sdk bridge: its `snapshot`, `query` and `act`, offered with the rest. */
  bridge?: ReturnType<typeof createAgent>;
}): PageWebMcp {
  const [view, setView] = useState<PageView | null>(null);
  const [activity, setActivity] = useState<WebMcpCall[]>([]);
  const [stopped, setStopped] = useState(false);
  const log = useRef<ToolResult[]>([]);
  const calls = useRef(0);

  /** Records a call as it starts; the returned function records how it ended. */
  const track = useCallback((tool: string) => {
    const id = ++calls.current;
    setActivity((all) =>
      [
        ...all,
        { id, tool, state: 'running' as const, start: Date.now() },
      ].slice(-PAGE_ACTIVITY_SIZE),
    );
    return (state: 'done' | 'failed') =>
      setActivity((all) =>
        all.map((call) =>
          call.id === id ? { ...call, state, end: Date.now() } : call,
        ),
      );
  }, []);

  useEffect(() => {
    if (stopped || !modelContext()) return undefined;
    const controller = new AbortController();
    const disposers: (() => void)[] = [];
    let drawn = 0;

    // Each tool's calls show as footprints; the bridge's are seen through its steps, since
    // ui-sdk registers those itself. A step the page marked for a person is refused.
    const traced = (tool: WebMcpTool): WebMcpTool => ({
      ...tool,
      execute: async (input) => {
        const ended = track(tool.name);
        try {
          const output = await tool.execute(input);
          const failed =
            typeof output === 'object' &&
            output !== null &&
            ('error' in output ||
              (output as { shown?: unknown }).shown === false);
          ended(failed ? 'failed' : 'done');
          return output;
        } catch (cause) {
          ended('failed');
          throw cause;
        }
      },
    });
    if (bridge)
      disposers.push(
        registerTools(bridge, {
          allow: (step) => {
            track('act')(step.confirm ? 'failed' : 'done');
            return !step.confirm;
          },
        }),
      );

    disposers.push(
      registerWebMcpTools([
        traced({
          name: 'render',
          title: 'Draw on the page',
          description: renderGuide('page'),
          inputSchema: RENDER_SCHEMA,
          annotations: { readOnlyHint: false, consequentialHint: false },
          execute: (input) => {
            const issues = checkViewSpec(input);
            if (issues.length > 0)
              return {
                shown: false,
                issues: [
                  'Nothing was drawn. Fix these and call render again:',
                  ...issues,
                ],
              };
            const results =
              input['data'] === undefined
                ? [...log.current]
                : [
                    ...log.current,
                    { tool: 'render', input: null, output: input['data'] },
                  ];
            setView({
              id: `webmcp-${++drawn}`,
              title: typeof input['title'] === 'string' ? input['title'] : '',
              root: input['root'] as ViewNode,
              toolResults: results,
            });
            return { shown: true };
          },
        }),
      ]),
    );

    if (toolsApi)
      fetch(toolsApi, { cache: 'no-store', signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { tools: [] }))
        .then((body: { tools?: Omit<WebMcpTool, 'execute'>[] }) => {
          if (controller.signal.aborted) return;
          disposers.push(
            registerWebMcpTools(
              (body.tools ?? []).map((tool) =>
                traced({
                  ...tool,
                  execute: async (input) => {
                    const response = await fetch(toolsApi, {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ name: tool.name, input }),
                    });
                    const answer = (await response
                      .json()
                      .catch(() => ({}))) as {
                      result?: unknown;
                      error?: string;
                    };
                    if (!response.ok)
                      return {
                        error: answer.error ?? `HTTP ${response.status}`,
                      };
                    if (tool.name !== 'ui_sdk_docs')
                      log.current = [
                        ...log.current,
                        { tool: tool.name, input, output: answer.result },
                      ].slice(-PAGE_LOG_SIZE);
                    return answer.result;
                  },
                }),
              ),
            ),
          );
        })
        .catch(() => undefined);

    return () => {
      controller.abort();
      for (const dispose of disposers) dispose();
    };
  }, [toolsApi, bridge, stopped, track]);

  return {
    view,
    closeView: () => setView(null),
    activity,
    stopped,
    stop: () => setStopped(true),
    resume: () => setStopped(false),
  };
}

/**
 * Which view to show when a page has both its assistant and a browser's agent drawing: the one
 * that came last. `fromPage` says the browser's agent made it.
 */
export function useLatestView(
  chatView: PageView | null,
  pageView: PageView | null,
): { view: PageView | null; fromPage: boolean } {
  const [front, setFront] = useState<'chat' | 'page'>('chat');
  const chatId = chatView?.id;
  const pageId = pageView?.id;
  useEffect(() => {
    if (chatId) setFront('chat');
  }, [chatId]);
  useEffect(() => {
    if (pageId) setFront('page');
  }, [pageId]);
  const view =
    front === 'page' ? (pageView ?? chatView) : (chatView ?? pageView);
  return { view, fromPage: view !== null && view === pageView };
}
