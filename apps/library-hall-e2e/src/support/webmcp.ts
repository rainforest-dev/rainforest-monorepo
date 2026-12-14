import { expect, type Page } from '@playwright/test';

type Registered = {
  name: string;
  execute: (input: unknown) => Promise<unknown>;
};

declare global {
  interface Window {
    __tools: Map<string, Registered>;
  }
}

/**
 * Chrome's WebMCP is behind a flag, so the suite stands in for `document.modelContext`: it keeps
 * what the page registers and lets the test call a tool the way a visitor's own agent would.
 */
export const standInModelContext = (page: Page) =>
  page.addInitScript(() => {
    window.__tools = new Map();
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        registerTool: (tool: Registered, opts?: { signal?: AbortSignal }) => {
          window.__tools.set(tool.name, tool);
          opts?.signal?.addEventListener('abort', () =>
            window.__tools.delete(tool.name),
          );
          return Promise.resolve();
        },
      },
    });
  });

/** Calls a registered tool in the page, as the browser's agent would, and returns its answer. */
export const callTool = (page: Page, name: string, input: unknown) =>
  page.evaluate(
    async ([n, i]) => {
      const tool = window.__tools.get(n as string);
      if (!tool) throw new Error(`no tool ${n}`);
      return JSON.parse(JSON.stringify(await tool.execute(i))) as unknown;
    },
    [name, input] as const,
  );

/** Waits until the page has offered every one of these tools. */
export const toolsOffered = (page: Page, names: string[]) =>
  expect
    .poll(() => page.evaluate(() => [...window.__tools.keys()]))
    .toEqual(expect.arrayContaining(names));
