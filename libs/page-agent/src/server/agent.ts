import type { LanguageModelV4 } from '@ai-sdk/provider';
import type { McpTool } from '@rainforest-dev/mcp-kit';
import { agentTools } from '@ui-sdk/core/agent';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  jsonSchema,
  type JSONSchema7,
  streamText,
  tool,
  type ToolSet,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { z } from 'zod';

import { checkView, viewComponentGuide, viewInput } from '../view/catalog';
import { type FallbackEvent, fallbackModel } from './fallback';
import type { AgentModel } from './models';

/** The most turns of one conversation the server reads, and the most model steps per reply. */
export const AGENT_MAX_MESSAGES = 60;
export const AGENT_MAX_STEPS = 8;
export const AGENT_MAX_BODY = 512 * 1024;

/** The page bridge's three tools, declared without `execute` so the browser runs each call. */
export function pageTools(): ToolSet {
  return Object.fromEntries(
    agentTools.map(({ name, description, inputSchema }) => [
      name,
      tool({
        description,
        inputSchema: jsonSchema(inputSchema as JSONSchema7),
      }),
    ]),
  );
}

/**
 * `show_view`: the model hands the page a view built from the catalog, as a json-render spec.
 * The server checks it; a refused view comes back to the model as an error listing what to fix,
 * and the browser draws only a view whose call succeeded.
 */
export function viewTool(): ToolSet[string] {
  return tool({
    description: [
      'Show the reader a generated view (cards, stats, tables, charts, lists, a timeline, tabs) when seeing the data laid out helps more than a sentence would.',
      'Pass a title and a spec: { root: "<element id>", elements: { "<id>": { type, props, children: ["<id>", ...] } } }. Every id in children must be a key of elements.',
      'Fill it with real data you already read with your other tools; never invent values. A new call replaces the view on screen.',
      'Components:',
      viewComponentGuide(),
    ].join('\n'),
    inputSchema: viewInput,
    execute: async (input) => {
      const checked = checkView(input);
      if (!checked.ok)
        throw new Error(
          `The view was not shown. Fix these and call show_view again:\n${checked.issues.slice(0, 12).join('\n')}`,
        );
      return { shown: checked.view.title };
    },
  });
}

/** A tool this server already serves over MCP, run here for the page agent. */
export function serverTool(mcp: McpTool): ToolSet[string] {
  return tool({
    description: mcp.description,
    inputSchema: z.object(mcp.input),
    execute: (input) => mcp.run(input as Record<string, unknown>, {}),
  });
}

export interface PageAgentOptions {
  /** What this page's assistant is for and how it should choose between its tools. */
  instructions: string;
  models: readonly AgentModel[];
  /** Tools that run on the server, next to the page's own. */
  serverTools: readonly McpTool[];
  /** Let the agent generate views with `show_view`. The page must draw them (`PageAgentView`). */
  views?: boolean;
  onFallback?: (event: FallbackEvent) => void;
}

/** One reply of a page agent as a UI message stream, from the first model of the chain that answers. */
export async function pageAgentResponse(
  messages: UIMessage[],
  { instructions, models, serverTools, views, onFallback }: PageAgentOptions,
  signal?: AbortSignal,
): Promise<Response> {
  let answeredBy: string | undefined;
  const named = models.map(({ name, model }): LanguageModelV4 => ({
    specificationVersion: 'v4',
    // Named as the env names it, so a fallback's log line matches the configuration.
    provider: name.slice(0, name.indexOf('/')),
    modelId: name.slice(name.indexOf('/') + 1),
    supportedUrls: model.supportedUrls,
    doGenerate: (options) => model.doGenerate(options),
    doStream: async (options) => {
      const result = await model.doStream(options);
      answeredBy = name;
      return result;
    },
  }));
  const result = streamText({
    model: fallbackModel(named, onFallback),
    instructions,
    messages: await convertToModelMessages(messages),
    tools: {
      ...pageTools(),
      ...(views && { show_view: viewTool() }),
      ...Object.fromEntries(serverTools.map((t) => [t.name, serverTool(t)])),
    },
    stopWhen: isStepCount(AGENT_MAX_STEPS),
    maxOutputTokens: views ? 4000 : 1500,
    // The chain is the retry: a second pass over every model only doubles the wait.
    maxRetries: 0,
    ...(signal && { abortSignal: signal }),
  });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      messageMetadata: ({ part }) =>
        part.type === 'finish' && answeredBy
          ? { model: answeredBy }
          : undefined,
      onError: () => 'The model could not answer.',
    }),
  });
}

export type AgentRequest =
  | { ok: true; messages: UIMessage[] }
  | { ok: false; status: number; error: string };

/**
 * Reads a chat request, refusing what did not come from this site's own page or is too large,
 * and keeping only what a page sends: no client `system` turns, no `file` parts.
 */
export async function readAgentRequest(
  request: Request,
): Promise<AgentRequest> {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin')
    return { ok: false, status: 403, error: 'cross-site request' };
  const tooLarge = {
    ok: false,
    status: 413,
    error: 'conversation too large',
  } as const;
  // A body that declares itself too large is refused unread; the bytes are counted either way.
  if (Number(request.headers.get('content-length')) > AGENT_MAX_BODY)
    return tooLarge;
  const text = await readCapped(request, AGENT_MAX_BODY);
  if (text === null) return tooLarge;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: 'not JSON' };
  }
  const messages = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(messages) || messages.length === 0)
    return { ok: false, status: 400, error: 'messages is required' };
  if (messages.length > AGENT_MAX_MESSAGES)
    return { ok: false, status: 413, error: 'conversation too long' };
  const turns = pageTurns(messages);
  if (turns.length === 0)
    return { ok: false, status: 400, error: 'messages is required' };
  return { ok: true, messages: turns };
}

function pageTurns(messages: unknown[]): UIMessage[] {
  return (messages as (Partial<UIMessage> | null)[])
    .filter(
      (message) => message?.role === 'user' || message?.role === 'assistant',
    )
    .map((message) => ({
      ...message,
      parts: (Array.isArray(message?.parts) ? message.parts : []).filter(
        (part: { type?: unknown } | null) =>
          part?.type === 'text' ||
          part?.type === 'step-start' ||
          (typeof part?.type === 'string' && part.type.startsWith('tool-')),
      ),
    })) as UIMessage[];
}

async function readCapped(
  request: Request,
  limit: number,
): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
