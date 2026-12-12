import type { McpTool } from '@rainforest-dev/mcp-kit';
import { getProjectGallery } from '@rainforest-dev/personal-data';
import { portfolioTools } from '@rainforest-dev/personal-portfolio/mcp';

import { PROFILE_TOOLS } from '@/mcp/catalog';

export function siteServerTools(): McpTool[] {
  return [
    ...PROFILE_TOOLS,
    ...portfolioTools({ getGallery: getProjectGallery }),
  ];
}
