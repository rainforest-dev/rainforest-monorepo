import {
  isToolContent,
  type McpTool,
  type ToolContext,
  ToolInputError,
} from '@rainforest-dev/mcp-kit';
import { z } from 'zod';

import { UI_SDK_COMPONENTS } from '../view/ui-sdk-components.gen';
import { contentAsData, readCapped } from './agent';
import type { RateDecision } from './rate-limit';
import { UI_SDK_DOCS } from './ui-sdk-docs.gen';

/** The largest tool call the route reads: a name and its input, never a conversation. */
export const PAGE_TOOL_MAX_BODY = 64 * 1024;

/** A tool as the page hands it to a browser's agent over WebMCP. */
export interface PageToolDescriptor {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; untrustedContentHint?: boolean };
}

/** `ui_sdk_docs` as a page tool: a module's own docs, served here so the page need not ship them. */
const uiSdkDocs: McpTool = {
  name: 'ui_sdk_docs',
  title: 'Read ui-sdk docs',
  description:
    'Read the docs of one ui-sdk module (its parts, how they nest, a usage example and the data attributes to style its states), before using it in render.',
  input: { module: z.string().min(1).max(100) },
  annotations: { readOnlyHint: true },
  run: ({ module }) =>
    UI_SDK_DOCS[String(module)] ??
    `No module named ${String(module)}. Modules: ${Object.keys(UI_SDK_COMPONENTS).join(', ')}`,
};

export interface PageToolsOptions {
  /** The app's own tools a browser's agent may call through the page. Built on first use. */
  tools?: () => McpTool[];
  /** Names the app in the server's log lines. */
  name: string;
  /** A per-visitor cap for a public route. */
  limit?: (client: string) => RateDecision;
  /** Who the tools run as, e.g. the login a forwarded tool passes on. */
  toolContext?: ToolContext;
}

/**
 * `/api/agent/tools`: the app's tools for a browser's own agent, which the page offers over
 * WebMCP and calls through here. `GET` lists them, `POST { name, input }` runs one. It needs no
 * model, so it works when the server's assistant is off. `ui_sdk_docs` is always there, for
 * the page's `render`.
 */
export function pageToolsHandlers({
  tools,
  name,
  limit,
  toolContext = {},
}: PageToolsOptions) {
  let all: McpTool[] | undefined;
  const list = (): McpTool[] => (all ??= [...(tools?.() ?? []), uiSdkDocs]);
  return {
    GET: (): Response =>
      Response.json(
        {
          tools: list().map((tool): PageToolDescriptor => ({
            name: tool.name,
            ...(tool.title ? { title: tool.title } : {}),
            description: tool.description,
            inputSchema: z.toJSONSchema(z.object(tool.input)) as Record<
              string,
              unknown
            >,
            annotations: {
              readOnlyHint: tool.annotations?.readOnlyHint === true,
              // What the app's tools return was written by people, not by this page.
              ...(tool !== uiSdkDocs ? { untrustedContentHint: true } : {}),
            },
          })),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      ),
    POST: async (request: Request, client = 'unknown'): Promise<Response> => {
      const site = request.headers.get('sec-fetch-site');
      if (site && site !== 'same-origin')
        return Response.json({ error: 'cross-site request' }, { status: 403 });
      const allowed = limit?.(client) ?? { ok: true };
      if (!allowed.ok)
        return Response.json(
          { error: 'too many requests', scope: allowed.scope },
          {
            status: 429,
            headers: { 'Retry-After': String(allowed.retryAfterSeconds) },
          },
        );
      const text =
        Number(request.headers.get('content-length')) > PAGE_TOOL_MAX_BODY
          ? null
          : await readCapped(request, PAGE_TOOL_MAX_BODY);
      if (text === null)
        return Response.json({ error: 'call too large' }, { status: 413 });
      let body: { name?: unknown; input?: unknown };
      try {
        body = JSON.parse(text) as typeof body;
      } catch {
        return Response.json({ error: 'not JSON' }, { status: 400 });
      }
      const tool = list().find((t) => t.name === body?.name);
      if (!tool)
        return Response.json(
          { error: `no tool named ${String(body?.name)}` },
          { status: 404 },
        );
      const input = z.object(tool.input).safeParse(body.input ?? {});
      if (!input.success)
        return Response.json(
          { error: z.prettifyError(input.error) },
          { status: 400 },
        );
      try {
        const result = await tool.run(input.data, toolContext);
        return Response.json({
          result: isToolContent(result) ? contentAsData(result) : result,
        });
      } catch (cause) {
        if (cause instanceof ToolInputError)
          return Response.json({ error: cause.message }, { status: 400 });
        console.error(`[${name}] page tool ${tool.name} failed`, cause);
        return Response.json({ error: 'the tool failed' }, { status: 500 });
      }
    },
  };
}
