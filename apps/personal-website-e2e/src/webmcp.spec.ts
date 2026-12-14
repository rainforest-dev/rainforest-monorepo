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

test.describe('the assistant lab over WebMCP', () => {
  test.beforeEach(async ({ page }) => {
    await standInModelContext(page);
  });

  test("a visitor's own agent draws on the lab page with no model on the server", async ({
    page,
  }) => {
    await page.goto('/lab/assistant');
    await expect
      .poll(() => page.evaluate(() => [...window.__tools.keys()]))
      .toEqual(expect.arrayContaining(['render', 'ui_sdk_docs']));

    expect(await callTool(page, 'ui_sdk_docs', { module: 'tabs' })).toEqual(
      expect.stringContaining('Tabs'),
    );
    expect(
      await callTool(page, 'render', {
        title: 'Years',
        root: {
          type: 'ul',
          props: { 'data-years': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/-1/output/years' } },
              children: [{ type: 'li', children: [{ $item: '' }] }],
            },
          ],
        },
        data: { years: ['2024', '2025'] },
      }),
    ).toEqual({ shown: true });
    const view = page.locator('[data-generated-view]');
    await expect(view).toContainText(
      "Made by your browser's agent over WebMCP",
    );
    await expect(view.locator('[data-years] li')).toHaveText(['2024', '2025']);
  });
});
