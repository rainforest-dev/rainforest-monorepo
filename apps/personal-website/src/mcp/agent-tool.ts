import { type McpTool, toJsonSchema } from '@rainforest-dev/mcp-kit/tool';
import type { AgentTool } from '@utils/ai';
import { z } from 'zod';

/**
 * What a tool may do to the visitor's page, and nothing else:
 * - read: returns this site's own content or page state;
 * - ui: flips a setting the visitor could flip by hand, or opens one of this site's pages.
 * Neither kind is consequential, so an agent never has to stop and ask its user first.
 */
export type AgentToolKind = 'read' | 'ui';

/** A tool defined once with zod, as the profile tools in `catalog.ts` are, plus its kind. */
export type KindedTool = McpTool & { kind: AgentToolKind };

const ANNOTATIONS = {
  read: { readOnlyHint: true, consequentialHint: false },
  ui: { readOnlyHint: false, consequentialHint: false },
} as const;

/** The kind an agent tool was registered as, read back from its annotations. */
export const agentToolKind = (tool: AgentTool): AgentToolKind =>
  tool.annotations?.readOnlyHint === false ? 'ui' : 'read';

/**
 * A zod-defined tool as WebMCP and the Prompt API take it: JSON Schema from the same
 * `toJsonSchema` the MCP server's descriptors use, and an `execute` that parses its input with the
 * same shape before running. An agent (or an on-device model that ignored its constraint) can send
 * anything, so nothing reaches `run` unparsed.
 */
export function toAgentTool(tool: McpTool, kind: AgentToolKind): AgentTool {
  const { name, description, inputSchema } = toJsonSchema(tool);
  const schema = z.object(tool.input);
  return {
    name,
    description,
    inputSchema,
    annotations: ANNOTATIONS[kind],
    // Async, so a bad input is a rejected promise like any other failure, never a sync throw.
    execute: async (input) => tool.run(schema.parse(input), {}),
  };
}
