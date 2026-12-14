import type { LanguageModelV4 } from '@ai-sdk/provider';
import {
  isToolContent,
  type McpTool,
  type ToolContent,
} from '@rainforest-dev/mcp-kit';
import { agentTools } from '@ui-sdk/core/agent';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  jsonSchema,
  type JSONSchema7,
  streamText,
  tool,
  type ToolSet,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { z } from 'zod';

import { checkViewSpec, threeGuide, uiSdkGuide } from '../view/spec';
import { UI_SDK_COMPONENTS } from '../view/ui-sdk-components.gen';
import { type FallbackEvent, fallbackModel } from './fallback';
import type { AgentModel } from './models';
import { UI_SDK_DOCS } from './ui-sdk-docs.gen';

/**
 * The one guard on a reply: how long it may run, start to end. The agent itself has no step,
 * token or tool cap; it stops when it has nothing more to do.
 */
export const AGENT_TIMEOUT_MS = 5 * 60 * 1000;
/** The largest request body the server reads. A guard on the server's memory, not on the agent. */
export const AGENT_MAX_BODY = 4 * 1024 * 1024;

/** The tool that puts whatever the agent made on the page. */
export const RENDER_TOOL = 'render';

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

export const renderInput = z.object({
  title: z.string().describe('A short name for what you made.'),
  // An object, not a string: given z.unknown(), models sent the whole tree as one JSON string,
  // which drew as text. A string root now fails validation and the model sends it again.
  root: z
    .looseObject({ type: z.string() })
    .describe(
      'The root node as a JSON object { type, props, children }, never a JSON string. See the tool description.',
    ),
});
export type RenderInput = z.infer<typeof renderInput>;

/**
 * `render`: the agent builds something for the person, in any form it likes, from ui-sdk parts
 * and plain HTML and SVG. The server checks it and answers with what is wrong, so the model can
 * fix it; the page draws the call's input.
 */
export function renderTool(): ToolSet[string] {
  return tool({
    description: [
      "Make something for the person to see or use, in whatever form fits: an overview, a chart, a timeline, a comparison, a story, a quiz, a small tool, anything. It is drawn on the page beside the chat with the page's own theme; a new call replaces it.",
      "Build it as a tree. A node is text, a number, or { type, props, children }. type is a ui-sdk part (below) or a lowercase HTML or SVG tag. props are the part's or element's props as JSON; style takes an object of CSS, and the theme is there as CSS variables (--background, --foreground, --card, --muted, --muted-foreground, --primary, --primary-foreground, --accent, --border, --success, --warning, --info, --destructive, --chart-1 to --chart-5, --radius).",
      'Data: any value can be { "$data": "<JSON pointer>" } into the results of this conversation\'s tool calls, an array oldest first of { tool, input, output }; "/0/output/results" is the first result\'s results and "/-1/output" the latest result. render and ui_sdk_docs are not in it. { type: "$each", props: { items: <value> }, children: [node] } repeats its children per item, and inside it { "$item": "<pointer>" } reads the current item and { "$index": true } its position. Point at the data instead of copying values out of it.',
      'Parts by ui-sdk module. Call ui_sdk_docs with a module name for its composition, usage and styling attributes before using one you do not know.',
      uiSdkGuide(),
      '3D: { type: "Scene", props: { height?: pixels, camera?: { position: [x, y, z], fov }, background?: colour }, children } is a 3D canvas you can place anywhere in the tree. Inside a Scene go only the 3D parts below (and $each); they go nowhere else. A scene has no light until you add one. Positions, rotations and scales are [x, y, z] arrays, rotations in radians; material is { color, metalness, roughness, emissive, emissiveIntensity, opacity, transparent, wireframe }. A colour can be a CSS colour or a theme variable like "var(--chart-1)". Files (Model url, GaussianSplat src, ExtrudedText font) load from this site only, as a path starting with /.',
      threeGuide(),
    ].join('\n'),
    inputSchema: renderInput,
    execute: async (input) => {
      const issues = checkViewSpec(input);
      if (issues.length > 0)
        throw new Error(
          `Nothing was drawn. Fix these and call render again:\n${issues.join('\n')}`,
        );
      return { shown: true };
    },
  });
}

/** `ui_sdk_docs`: one ui-sdk module's own docs, so the agent can learn a part before it uses it. */
export function uiSdkDocsTool(): ToolSet[string] {
  return tool({
    description:
      'Read the docs of one ui-sdk module (its parts, how they nest, a usage example and the data attributes to style its states).',
    inputSchema: z.object({
      module: z.string().describe('A module name, like "tabs" or "meter".'),
    }),
    execute: async ({ module }) =>
      UI_SDK_DOCS[module] ??
      `No module named ${module}. Modules: ${Object.keys(UI_SDK_COMPONENTS).join(', ')}`,
  });
}

/**
 * An MCP tool's content blocks as plain data: each text block, parsed when it is JSON, and an
 * image as only its type. A tool result travels to the browser and back with every turn, so
 * the bytes of an image would soon fill the request; a view shows the picture by its URL.
 */
export function contentAsData(result: ToolContent): unknown {
  const blocks = result.content.map((block) => {
    if (block.type === 'text') {
      try {
        return JSON.parse(block.text) as unknown;
      } catch {
        return block.text;
      }
    }
    if (block.type === 'image')
      return { image: block.mimeType, note: 'left out; show it by its URL' };
    return { [block.type]: 'left out' };
  });
  return result.structuredContent ?? (blocks.length === 1 ? blocks[0] : blocks);
}

/** A tool this server already serves over MCP, run here for the page agent. */
export function serverTool(mcp: McpTool): ToolSet[string] {
  return tool({
    description: mcp.description,
    inputSchema: z.object(mcp.input),
    execute: async (input) => {
      const result = await mcp.run(input as Record<string, unknown>, {});
      return isToolContent(result) ? contentAsData(result) : result;
    },
  });
}

export interface PageAgentOptions {
  /** What this page is. Say what it is for, not how to use the tools. */
  instructions: string;
  models: readonly AgentModel[];
  /** Tools that run on the server, next to the page's own. */
  serverTools: readonly McpTool[];
  /** Give the agent `render` and `ui_sdk_docs`. The page draws what it renders (`PageAgentView`). */
  render?: boolean;
  onFallback?: (event: FallbackEvent) => void;
}

/** One reply of a page agent as a UI message stream, from the first model of the chain that answers. */
export async function pageAgentResponse(
  messages: UIMessage[],
  { instructions, models, serverTools, render, onFallback }: PageAgentOptions,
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
  const timeout = AbortSignal.timeout(AGENT_TIMEOUT_MS);
  const result = streamText({
    model: fallbackModel(named, onFallback),
    instructions,
    messages: await convertToModelMessages(messages),
    tools: {
      ...pageTools(),
      ...(render && {
        [RENDER_TOOL]: renderTool(),
        ui_sdk_docs: uiSdkDocsTool(),
      }),
      ...Object.fromEntries(serverTools.map((t) => [t.name, serverTool(t)])),
    },
    // Keep going while the model calls tools that run here; a page tool ends the request,
    // and the browser sends its result back for the next one.
    stopWhen: () => false,
    // The chain is the retry: a second pass over every model only doubles the wait.
    maxRetries: 0,
    abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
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
 * Reads a chat request from this site's own page. Only the person's and the agent's turns, and
 * only their text and tool parts, reach the model: a system turn or a file from the client is
 * dropped, so the page cannot rewrite the instructions.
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
  if (!Array.isArray(messages))
    return { ok: false, status: 400, error: 'messages is required' };
  const turns = (messages as Partial<UIMessage>[])
    .filter(
      (message) => message?.role === 'user' || message?.role === 'assistant',
    )
    .map((message) => ({
      ...message,
      parts: (Array.isArray(message.parts) ? message.parts : []).filter(
        (part) =>
          part?.type === 'text' ||
          part?.type === 'step-start' ||
          (typeof part?.type === 'string' && part.type.startsWith('tool-')),
      ),
    })) as UIMessage[];
  if (turns.length === 0)
    return { ok: false, status: 400, error: 'messages is required' };
  return { ok: true, messages: turns };
}

/**
 * The body as text, read a chunk at a time and dropped the moment it passes `limit` bytes, so a
 * chunked body with no Content-Length cannot make the server hold more than the cap.
 */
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
