import type { createAgent } from '@ui-sdk/react/agent';
import {
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai';

type PageAgent = ReturnType<typeof createAgent>;

/** The bridge's tools, which a page agent's browser runs for the model. */
export const PAGE_TOOLS: readonly string[] = ['snapshot', 'query', 'act'];

export type PageToolOutcome =
  | { state: 'output-available'; output: unknown }
  | { state: 'output-error'; errorText: string };

/** Runs one of the bridge's tools for the model, turning a failure into its error text. */
export async function runPageTool(
  agent: PageAgent,
  toolName: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<PageToolOutcome> {
  try {
    const output =
      toolName === 'act'
        ? await agent.act(input as never, signal ? { signal } : undefined)
        : toolName === 'query'
          ? await agent.query(input as never)
          : agent.snapshot();
    return { state: 'output-available', output };
  } catch (cause) {
    return {
      state: 'output-error',
      errorText: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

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
  const start = parts.findLastIndex((part) => part.type === 'step-start');
  return parts
    .slice(start + 1)
    .some((part) => PAGE_TOOLS.some((name) => part.type === `tool-${name}`));
}
