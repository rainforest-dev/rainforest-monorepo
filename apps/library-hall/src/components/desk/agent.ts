'use client';

import { createPageBridge } from '@rainforest-dev/page-agent/react';

/**
 * The page's one bridge: it reads and changes the desk's controls for the assistant, and for a
 * browser's own agent over WebMCP (the desk offers it there through `usePageWebMcp`). It shows the agent's cursor at each control it works;
 * a control marked `data-agent-confirm` is refused until this asks the reader.
 */
export const agent = createPageBridge();
