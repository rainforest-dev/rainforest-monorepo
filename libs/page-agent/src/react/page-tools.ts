import type { createAgent } from '@ui-sdk/react/agent';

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
