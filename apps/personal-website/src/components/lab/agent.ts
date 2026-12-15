import { createPageBridge } from '@rainforest-dev/page-agent/react';
import { registerTools } from '@ui-sdk/react/agent';

/**
 * The lab page's one bridge: it reads and changes the explorer's controls for the assistant,
 * and for a browser's own agent over WebMCP. It shows the agent's cursor at each control it works,
 * and a control marked `data-agent-confirm` is refused.
 */
export const agent = createPageBridge();

if (typeof document !== 'undefined')
  registerTools(agent, { allow: (step) => !step.confirm });
