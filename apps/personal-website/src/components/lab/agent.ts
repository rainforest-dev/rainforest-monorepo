import { createAgent, registerTools } from '@ui-sdk/react/agent';

/**
 * The lab page's one bridge: it reads and changes the explorer's controls for the assistant,
 * and for a browser's own agent over WebMCP. A control marked `data-agent-confirm` is refused.
 */
export const agent = createAgent();

if (typeof document !== 'undefined')
  registerTools(agent, { allow: (step) => !step.confirm });
