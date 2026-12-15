import type { McpTool, ToolContext } from '@rainforest-dev/mcp-kit';

import { pageAgentResponse, readAgentRequest } from './agent';
import { type AgentModels, agentModels } from './models';
import { pageToolsHandlers } from './page-tools';
import type { RateDecision } from './rate-limit';

type Env = Record<string, string | undefined>;

export interface PageAgentRouteOptions {
  env: Env;
  /** The env prefix of the model chain: `MEMORIES_AGENT` reads `MEMORIES_AGENT_MODELS`. */
  prefix: string;
  /** Names the app in the server's log lines. */
  name: string;
  /** What the page is. Nothing on how to use the tools: the agent decides that. */
  instructions: string;
  /** The app's own MCP tools, run here. Built on the first reply. */
  serverTools?: () => McpTool[];
  /** Keep only the tools marked `readOnlyHint`, so the agent can read but not change the app. */
  readOnly?: boolean;
  /** A per-visitor cap for a public route; a private app behind its own gate needs none. */
  limit?: (client: string) => RateDecision;
  /** Who the app's tools run as: the login a forwarded tool passes on to its own app. */
  toolContext?: ToolContext;
  /** The model chain, when not read from `env`: for tests. */
  models?: AgentModels;
}

/** Whether a tool says it only reads. A tool that says nothing is taken to change things. */
export function isReadOnlyTool(tool: McpTool): boolean {
  return tool.annotations?.readOnlyHint === true;
}

/**
 * `/api/agent` for an app: `GET` says which models answer, first to last (none means the
 * assistant is off), and `POST` is one reply; `tools` serves `/api/agent/tools`. The model runs on the server with its key; the
 * page tools run in the browser, the app's MCP tools run here, and the agent can render.
 */
export function pageAgentHandlers(options: PageAgentRouteOptions) {
  const { env, prefix, name, instructions, readOnly, limit, toolContext } =
    options;
  let chain: AgentModels | undefined;
  let tools: McpTool[] | undefined;
  const models = (): AgentModels => {
    if (!chain) {
      chain = options.models ?? agentModels(env, prefix);
      for (const reason of chain.skipped)
        console.warn(`[${name}] agent skips ${reason}`);
    }
    return chain;
  };
  const serverTools = (): McpTool[] => {
    tools ??= (options.serverTools?.() ?? []).filter(
      (tool) => !readOnly || isReadOnlyTool(tool),
    );
    return tools;
  };
  return {
    /** `/api/agent/tools`: the same tools for a browser's own agent over WebMCP, model or none. */
    tools: pageToolsHandlers({
      tools: serverTools,
      name,
      limit,
      ...(toolContext && { toolContext }),
    }),
    GET: (): Response =>
      Response.json(
        { models: models().models.map(({ name: model }) => model) },
        { headers: { 'Cache-Control': 'no-store' } },
      ),
    POST: async (request: Request, client = 'unknown'): Promise<Response> => {
      const { models: available } = models();
      if (available.length === 0)
        return Response.json(
          { error: 'no model is configured' },
          { status: 503 },
        );
      const read = await readAgentRequest(request);
      if (!read.ok)
        return Response.json({ error: read.error }, { status: read.status });
      const allowed = limit?.(client) ?? { ok: true };
      if (!allowed.ok)
        return Response.json(
          { error: 'too many requests', scope: allowed.scope },
          {
            status: 429,
            headers: { 'Retry-After': String(allowed.retryAfterSeconds) },
          },
        );
      return pageAgentResponse(
        read.messages,
        {
          instructions,
          models: available,
          serverTools: serverTools(),
          ...(toolContext && { toolContext }),
          render: true,
          onFallback: ({ from, to, error }) =>
            console.warn(
              `[${name}] agent: ${from} failed${to ? `, trying ${to}` : ''}: ${String(error)}`,
            ),
        },
        request.signal,
      );
    },
  };
}
