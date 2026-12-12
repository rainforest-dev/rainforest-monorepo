import { createAgent, registerTools } from '@ui-sdk/react/agent';

export const agent = createAgent();

if (typeof document !== 'undefined')
  registerTools(agent, { allow: (step) => !step.confirm });
