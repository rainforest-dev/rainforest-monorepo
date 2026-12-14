import { expect, type Page, test } from '@playwright/test';

type Registered = {
  name: string;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: unknown) => Promise<unknown>;
};

declare global {
  interface Window {
    __tools: Map<string, Registered>;
  }
}

// Chrome's WebMCP is behind a flag, so the suite stands in for document.modelContext: it keeps
// what the page registers and lets the test call a tool the way a visitor's agent would.
const standInModelContext = (page: Page) =>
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

const callTool = (page: Page, name: string, input: unknown) =>
  page.evaluate(
    async ([n, i]) => {
      const tool = window.__tools.get(n as string);
      if (!tool) throw new Error(`no tool ${n}`);
      return JSON.parse(JSON.stringify(await tool.execute(i)));
    },
    [name, input] as const,
  );

const toolsReady = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => [...window.__tools.keys()].sort()))
    .toEqual(
      expect.arrayContaining([
        'filter_portfolio',
        'get_page',
        'open_page',
        'search_site',
        'set_language',
        'set_theme',
      ]),
    );

test.describe('the WebMCP site tools', () => {
  test.beforeEach(async ({ page }) => {
    await standInModelContext(page);
  });

  test('set_theme drives the same switch as the settings menu', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await toolsReady(page);

    await callTool(page, 'set_theme', { theme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme-pref',
      'dark',
    );
  });

  test('filter_portfolio filters the cards and writes ?tech=', async ({
    page,
  }) => {
    await page.goto('/portfolio');
    await toolsReady(page);

    await callTool(page, 'filter_portfolio', { technology: 'react' });
    await expect(page).toHaveURL(/[?&]tech=React\b/);
    await expect(page.locator('[data-portfolio-filter]')).toBeVisible();
    const hidden = await page.locator('[data-project-card][hidden]').count();
    expect(hidden).toBeGreaterThan(0);
  });
});
