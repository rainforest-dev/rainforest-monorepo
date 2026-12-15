import type { LanguageModelV4 } from '@ai-sdk/provider';
import {
  isToolContent,
  type McpTool,
  type ToolContent,
  type ToolContext,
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

import { renderGuide } from '../view/render-guide';
import {
  checkViewSpec,
  nodeIds,
  replaceNode,
  type ViewNode,
} from '../view/spec';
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
/** The tool that changes one node of what is on the page, as a proposal the person applies. */
export const RENDER_PATCH_TOOL = 'render_patch';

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
    description: renderGuide('conversation'),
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

export const renderPatchInput = z.object({
  id: z.string().describe('The id of the node to change.'),
  node: z
    .looseObject({ type: z.string() })
    .describe(
      'The node to put in its place, a JSON object { type, id?, props, children } built as for render. $data reads the tool results as they are now.',
    ),
});

/**
 * The view on the page as the conversation left it: the last render that was drawn, with every
 * change made to it since. `null` when nothing was drawn yet.
 */
export function viewInConversation(
  messages: readonly UIMessage[],
): ViewNode | null {
  let tree: ViewNode | null = null;
  for (const message of messages)
    for (const part of message.parts) {
      if (
        part.type === `tool-${RENDER_TOOL}` &&
        part.state === 'output-available'
      )
        tree = (part.input as RenderInput).root as ViewNode;
      else if (
        part.type === `tool-${RENDER_PATCH_TOOL}` &&
        part.state === 'output-available' &&
        tree
      ) {
        const { id, node } = part.input as { id: string; node: ViewNode };
        tree = replaceNode(tree, id, node) ?? tree;
      }
    }
  return tree;
}

/**
 * `render_patch`: the agent changes one node of the view and leaves the rest. The page shows the
 * change over the old node, and the person applies it or keeps the old one.
 */
export function renderPatchTool(
  messages: readonly UIMessage[],
): ToolSet[string] {
  return tool({
    description:
      'Change one part of the view on the page and leave the rest as it is: give the id of a node from your last render and the node to put in its place. The person sees the change marked over the old part and applies it or keeps the old one. To change more than one part, or a part with no id, call render instead.',
    inputSchema: renderPatchInput,
    execute: async ({ id, node }) => {
      const tree = viewInConversation(messages);
      if (!tree)
        throw new Error('There is no view on the page yet. Call render.');
      const next = replaceNode(tree, id, node as ViewNode);
      if (!next) {
        const ids = nodeIds(tree);
        throw new Error(
          ids.length > 0
            ? `No node has the id "${id}". The ids in the view are: ${ids.join(', ')}.`
            : `No node in the view has an id. Call render, giving the parts that may change an id.`,
        );
      }
      const issues = checkViewSpec({ root: next });
      if (issues.length > 0)
        throw new Error(
          `Nothing was changed. Fix these and call render_patch again:\n${issues.join('\n')}`,
        );
      return { proposed: true };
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
export function serverTool(
  mcp: McpTool,
  context: ToolContext = {},
): ToolSet[string] {
  return tool({
    description: mcp.description,
    inputSchema: z.object(mcp.input),
    execute: async (input) => {
      const result = await mcp.run(input as Record<string, unknown>, context);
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
  /** Who the server tools run as, e.g. the login a forwarded tool passes on. */
  toolContext?: ToolContext;
  /** Give the agent `render` and `ui_sdk_docs`. The page draws what it renders (`PageAgentView`). */
  render?: boolean;
  onFallback?: (event: FallbackEvent) => void;
}

/** One reply of a page agent as a UI message stream, from the first model of the chain that answers. */
export async function pageAgentResponse(
  messages: UIMessage[],
  {
    instructions,
    models,
    serverTools,
    toolContext,
    render,
    onFallback,
  }: PageAgentOptions,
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
        [RENDER_PATCH_TOOL]: renderPatchTool(messages),
        ui_sdk_docs: uiSdkDocsTool(),
      }),
      ...Object.fromEntries(
        serverTools.map((t) => [t.name, serverTool(t, toolContext)]),
      ),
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
    .map((message) => {
      const parts = (Array.isArray(message.parts) ? message.parts : []).filter(
        (part) =>
          part?.type === 'text' ||
          part?.type === 'step-start' ||
          (typeof part?.type === 'string' && part.type.startsWith('tool-')),
      );
      const picked = pickedNode(message);
      const page = pageOf(message);
      const notes = [
        ...(page ? [{ type: 'text', text: pageNote(page) }] : []),
        ...(picked ? [{ type: 'text', text: pickedNote(picked) }] : []),
      ];
      return { ...message, parts: [...notes, ...parts] };
    }) as UIMessage[];
  if (turns.length === 0)
    return { ok: false, status: 400, error: 'messages is required' };
  return { ok: true, messages: turns };
}

/** The id of the view node the person picked before writing this message, if any. */
function pickedNode(message: Partial<UIMessage>): string | null {
  if (message.role !== 'user') return null;
  const node = (message.metadata as { node?: unknown } | undefined)?.node;
  return typeof node === 'string' && node.length > 0 && node.length <= 100
    ? node
    : null;
}

/** The page the person wrote this message on, when the chat sent it along. */
function pageOf(
  message: Partial<UIMessage>,
): { title: string; path: string } | null {
  if (message.role !== 'user') return null;
  const page = (message.metadata as { page?: unknown } | undefined)?.page as
    { title?: unknown; path?: unknown } | undefined;
  const { title, path } = page ?? {};
  return typeof title === 'string' &&
    title.length <= 200 &&
    typeof path === 'string' &&
    path.startsWith('/') &&
    path.length <= 500
    ? { title, path }
    : null;
}

/** What the model reads of where the person was: a conversation can span several pages. */
export const pageNote = ({ title, path }: { title: string; path: string }) =>
  `(Written on the page ${JSON.stringify(title)} at ${JSON.stringify(path)}.)`;

/** What the model reads of the person's pick: which part of the view the message is about. */
export const pickedNote = (id: string): string =>
  `(The person picked the part of the view with id ${JSON.stringify(id)}: this message is about that part, and if it asks for a change, only that part should change.)`;

/**
 * The body as text, read a chunk at a time and dropped the moment it passes `limit` bytes, so a
 * chunked body with no Content-Length cannot make the server hold more than the cap.
 */
export async function readCapped(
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
