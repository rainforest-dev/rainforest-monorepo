import { expect, test } from '@playwright/test';

import { callTool, standInModelContext, toolsOffered } from './support/webmcp';

test.describe('the library assistant in the bar', () => {
  test('opens and closes beside any page', async ({ page }) => {
    await page.goto('/');
    const toggle = page.locator('[data-library-agent-toggle]');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const panel = page.locator('[data-library-agent]');
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await panel.getByRole('button', { name: '關閉助理' }).click();
    await expect(panel).toBeHidden();
  });

  test('is left out of the desk, which has its own', async ({ page }) => {
    await page.goto('/desk');
    await expect(page.locator('[data-library-bar]')).toBeVisible();
    await expect(page.locator('[data-library-agent-toggle]')).toHaveCount(0);
  });

  test("a browser's own agent reads the library and draws a view, which opens the panel", async ({
    page,
  }) => {
    await standInModelContext(page);
    await page.goto('/');
    await toolsOffered(page, [
      'render',
      'search_library',
      'get_reading_queue',
      'ui_sdk_docs',
      'snapshot',
    ]);

    const found = (await callTool(page, 'search_library', {
      query: 'tides',
    })) as { results: { title: string }[] };
    expect(found.results.map((hit) => hit.title)).toEqual(['Copper Tides']);

    expect(
      await callTool(page, 'render', {
        title: '潮汐',
        root: {
          type: 'ul',
          props: { 'data-hits': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/0/output/results' } },
              children: [{ type: 'li', children: [{ $item: '/title' }] }],
            },
          ],
        },
      }),
    ).toEqual({ shown: true });
    const panel = page.locator('[data-library-agent]');
    await expect(panel).toBeVisible();
    const view = panel.locator('[data-generated-view]');
    await expect(view).toContainText('瀏覽器的 agent 透過 WebMCP 產生的畫面');
    await expect(view.locator('[data-hits] li')).toHaveText(['Copper Tides']);
  });
});
