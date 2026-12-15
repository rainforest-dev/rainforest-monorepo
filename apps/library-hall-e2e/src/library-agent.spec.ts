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

    // What the browser's agent did shows on the page, with a stop that takes the tools back.
    const banner = page.locator('[data-webmcp-banner]');
    await expect(banner.locator('[data-webmcp-summary]')).toHaveText(
      '搜尋了圖書館・畫了畫面',
    );
    await banner.getByRole('button', { name: '停止' }).click();
    await expect(banner).toContainText('已收回這一頁的工具');
    await expect.poll(() => page.evaluate(() => window.__tools.size)).toBe(0);
    await banner.getByRole('button', { name: '重新開放' }).click();
    await toolsOffered(page, ['render', 'search_library', 'snapshot']);
  });

  test('the search box hands a question to the assistant, and the conversation follows to the next page', async ({
    page,
  }) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: '搜尋整座圖書館' });
    await search.fill('潮汐的書在哪');
    await page
      .getByRole('button', { name: /問助理：「潮汐的書在哪」/ })
      .click();
    const panel = page.locator('[data-library-agent]');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('潮汐的書在哪');
    await expect(panel).toContainText('圖書館裡找到 1 筆：Copper Tides');
    // The next message carries this page, on a chip the reader can take off.
    const chip = panel.locator('[data-page-chip]');
    await expect(chip).toContainText('這一頁');
    await chip.getByRole('button', { name: '不附上這一頁' }).click();
    await expect(chip).toHaveCount(0);

    // Another page of the library picks the conversation up, marked where it moved.
    await page.goto('/no-such-shelf');
    await page.locator('[data-library-agent-toggle]').click();
    await expect(panel).toContainText('圖書館裡找到 1 筆：Copper Tides');
    await expect(panel.locator('[data-page-divider]')).toHaveCount(1);
    await expect(panel.locator('[data-page-chip]')).toBeVisible();
  });
});

test.describe('the library assistant on a dual-screen device', () => {
  test.use({ viewport: { width: 1902, height: 537 } });

  test('takes the right screen, with the input at the top', async ({
    page,
  }) => {
    // Chromium's emulation of a fold down the middle, as a Surface Duo held open reports it.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1902,
      height: 537,
      deviceScaleFactor: 1,
      mobile: false,
      displayFeature: { orientation: 'vertical', offset: 951, maskLength: 0 },
    });
    await page.goto('/');
    await page.locator('[data-library-agent-toggle]').click();
    const panel = page.locator('[data-library-agent]');
    const box = (await panel.boundingBox())!;
    expect(Math.round(box.x)).toBe(951);
    expect(Math.round(box.width)).toBe(951);
    const input = panel.getByRole('textbox', { name: '傳訊息給助理' });
    const title = panel.getByRole('heading', { name: '助理' });
    expect((await input.boundingBox())!.y).toBeLessThan(
      (await title.boundingBox())!.y,
    );
  });
});
