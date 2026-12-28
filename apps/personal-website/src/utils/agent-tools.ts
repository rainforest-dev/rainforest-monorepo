import type { AgentTool } from '@utils/ai';
import type { Searchable } from '@utils/search';
import { browserSiteControls } from '@utils/site-controls';
import { createSiteTools } from '@utils/site-tools';

import { type AgentToolKind, agentToolKind } from '@/mcp/agent-tool';
import { toToolDescriptors } from '@/mcp/catalog';

export interface AgentToolsOptions {
  /** The command palette's records, for search_site and open_page. */
  records: Searchable[];
  /** Goes to a same-site path. The layout passes Astro's ClientRouter `navigate`. */
  navigate?: (path: string) => void;
}

/**
 * Every tool this site hands a visitor's agent over WebMCP: the profile tools, then the site's
 * own controls. The command palette registers exactly this list and `/lab/agent` describes
 * exactly this list, so the page can never advertise a tool the site does not register.
 */
export function agentTools({
  records,
  navigate,
}: AgentToolsOptions): AgentTool[] {
  return [
    ...toToolDescriptors(),
    ...createSiteTools({ records, controls: browserSiteControls(navigate) }),
  ];
}

export interface AgentToolSummary {
  name: string;
  description: string;
  kind: AgentToolKind;
}

/** The same list as `agentTools`, described for a page. Touches no DOM, so it can prerender. */
export const agentToolSummaries = (): AgentToolSummary[] =>
  agentTools({ records: [] }).map((tool) => ({
    name: tool.name,
    description: tool.description,
    kind: agentToolKind(tool),
  }));
