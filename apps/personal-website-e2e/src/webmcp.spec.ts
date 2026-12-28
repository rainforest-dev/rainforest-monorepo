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

  test('get_page reports the page, its language and the portfolio filter', async ({
    page,
  }) => {
    await page.goto('/zh/portfolio?tech=React');
    await toolsReady(page);

    const state = (await callTool(page, 'get_page', {})) as {
      path: string;
      language: string;
      portfolio: { filter: string; technologies: string[] } | null;
    };
    expect(state.path).toBe('/zh/portfolio');
    expect(state.language).toBe('zh');
    expect(state.portfolio?.filter).toBe('React');
    expect(state.portfolio?.technologies).toContain('React');
  });

  test('set_language opens the same page in the other language', async ({
    page,
  }) => {
    await page.goto('/portfolio');
    await toolsReady(page);

    await callTool(page, 'set_language', { language: 'zh' });
    await expect(page).toHaveURL(/\/zh\/portfolio\/?$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  });

  test('search_site finds a case study and open_page opens it', async ({
    page,
  }) => {
    await page.goto('/portfolio');
    await toolsReady(page);

    const results = (await callTool(page, 'search_site', {
      query: 'Hoogii',
      kind: 'project',
    })) as { id: string; kind: string; title: string }[];
    expect(results[0]).toMatchObject({
      kind: 'project',
      title: 'Hoogii Wallet',
    });
    // Ids and titles only: nothing a visitor wrote, no links to follow.
    expect(Object.keys(results[0]).sort()).toEqual(['id', 'kind', 'title']);

    await callTool(page, 'open_page', { id: results[0].id });
    // The dev server compiles a case study on its first request.
    await expect(page).toHaveURL(/\/portfolio\/hoogii-wallet\/?$/, {
      timeout: 30_000,
    });
  });

  test("rejects input outside a tool's schema and changes nothing", async ({
    page,
  }) => {
    await page.goto('/portfolio');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await toolsReady(page);

    const outcome = await page.evaluate(async () => {
      try {
        await window.__tools.get('set_theme')?.execute({ theme: 'sepia' });
        return 'ran';
      } catch {
        return 'rejected';
      }
    });
    expect(outcome).toBe('rejected');
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme-pref',
      'system',
    );
  });
});
