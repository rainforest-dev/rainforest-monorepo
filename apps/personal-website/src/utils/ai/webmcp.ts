import type { ToolDescriptor } from '@rainforest-dev/web-ai';

/**
 * WebMCP tool annotations this site sets. `consequentialHint` asks the agent to confirm with its
 * user first; nothing here is consequential, so it is always false and spelled out, not omitted.
 */
export interface AgentToolAnnotations {
  readOnlyHint: boolean;
  consequentialHint?: boolean;
}

/** A tool as this site hands it to WebMCP. Without `annotations` it is read-only. */
export type AgentTool = ToolDescriptor & { annotations?: AgentToolAnnotations };

type ModelContext = {
  // Returns a Promise since Chrome 151; earlier builds returned undefined.
  registerTool: (
    descriptor: ToolDescriptor & { annotations: AgentToolAnnotations },
    options: { signal: AbortSignal },
  ) => unknown;
};

/** What the caller gets back: whether anything was registered, and the one way to undo it. */
export interface AgentToolRegistration {
  /** False when the browser has no WebMCP. */
  registered: boolean;
  /** Unregisters everything this call registered. Idempotent, and a no-op when nothing was. */
  dispose: () => void;
}

/**
 * The browser's WebMCP entry point. `document.modelContext` is current; `navigator.modelContext`
 * was deprecated in Chrome 150 and removed in 152, and is read only so Chrome 148 to 151 work.
 * https://developer.chrome.com/docs/ai/webmcp/updates
 */
function modelContext(): ModelContext | undefined {
  const fromDocument = (document as Document & { modelContext?: ModelContext })
    .modelContext;
  const fromNavigator = (
    navigator as Navigator & { modelContext?: ModelContext }
  ).modelContext;
  const context = fromDocument ?? fromNavigator;
  return context?.registerTool ? context : undefined;
}

/**
 * Expose tools to the visitor's own agent via WebMCP.
 *
 * The visitor brings the agent; this site only provides tools, holds no model key and pays for
 * no inference. Every tool runs in the visitor's page with the visitor's browser identity, so
 * each one either reads this site's own content or flips a UI setting. None submits a form or
 * sends anything anywhere.
 *
 * WebMCP has no `unregisterTool()` (removed in Chrome 148): aborting the signal a tool was
 * registered with is the only way to remove it. So this owns the `AbortController` and hands
 * back a `dispose`, rather than taking a signal: a caller cannot forget to abort a controller it
 * never created.
 *
 * `registerTool()` returns a Promise since Chrome 151 and rejects on, for example, a duplicate
 * name. A rejection only means that one tool is missing, so it is logged and never thrown into
 * the page.
 */
export function registerAgentTools(tools: AgentTool[]): AgentToolRegistration {
  const context = modelContext();
  if (!context) return { registered: false, dispose: () => undefined };

  const controller = new AbortController();
  for (const { annotations, ...tool } of tools) {
    try {
      const pending = context.registerTool(
        {
          ...tool,
          annotations: annotations ?? { readOnlyHint: true },
        },
        { signal: controller.signal },
      );
      if (pending instanceof Promise) {
        pending.catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            console.warn(`WebMCP: could not register ${tool.name}`, cause);
          }
        });
      }
    } catch (cause) {
      console.warn(`WebMCP: could not register ${tool.name}`, cause);
    }
  }

  // `abort()` is itself idempotent, so repeat disposal needs no extra bookkeeping.
  return { registered: true, dispose: () => controller.abort() };
}
