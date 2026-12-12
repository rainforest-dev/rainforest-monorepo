'use client';

import { createAgent, registerTools } from '@ui-sdk/react/agent';

/**
 * The page's one bridge: it reads and changes the desk's controls for the assistant, and for a
 * browser's own agent over WebMCP. No `allow` here, so a control later marked
 * `data-agent-confirm` is refused until this asks the reader.
 */
export const agent = createAgent();

if (typeof document !== 'undefined')
  registerTools(agent, { allow: (step) => !step.confirm });
