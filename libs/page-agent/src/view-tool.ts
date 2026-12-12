import { tool, type ToolSet } from 'ai';

import { checkView, propsGuide, RENDER_VIEW, viewInput } from './view';

/**
 * `render_view`: the model shows a view built from the catalog's components. The server only
 * checks it; the browser draws the call's input once the check passed, and a refused view
 * comes back to the model with what to fix.
 */
export function renderViewTool(): ToolSet {
  return {
    [RENDER_VIEW]: tool({
      description: `Show the person a view built from these components, when a layout says more than a paragraph: a profile at a glance, a timeline, a comparison, a list of links. Write it from data you got from other tools, never invented. The view appears in the page; reply with at most one sentence about it afterwards. If the result says ok: false, fix the issues and call again.

A view is a flat map of elements. Each element has a type, its props (write every prop; use null for one you leave out) and children, the keys of its child elements.

${propsGuide()}`,
      inputSchema: viewInput,
      execute: async (input) => checkView(input),
    }),
  };
}
