import { expect, test } from '@playwright/test';

import { QUEUE } from './support/fixture-vault';
import { hideDevToolbar } from './support/phone';
import { resetVault } from './support/vault';
import { callTool, standInModelContext, toolsOffered } from './support/webmcp';

test.beforeEach(async ({ page }) => {
  resetVault();
  await hideDevToolbar(page);
  await standInModelContext(page);
});

test.describe('the assistant page over WebMCP', () => {
  test("a browser's own agent reads the queue and draws it from the result", async ({
    page,
  }) => {
    await page.goto('/rack/assistant');
    await toolsOffered(page, [
      'render',
      'get_reading_queue',
      'search_kb',
      'ui_sdk_docs',
      'snapshot',
    ]);

    const queue = (await callTool(page, 'get_reading_queue', {
      tier: 1,
      limit: 3,
    })) as { queue: { title: string }[] };
    const firstTier = QUEUE.titles
      .filter(([tier]) => tier === 1)
      .slice(0, 3)
      .map(([, title]) => title);
    expect(queue.queue.map((item) => item.title)).toEqual(firstTier);

    // A tree the page refuses draws nothing and says why, so the agent can fix it.
    expect(
      await callTool(page, 'render', {
        title: 'Bad',
        root: { type: 'script', children: ['alert(1)'] },
      }),
    ).toMatchObject({ shown: false });
    await expect(page.locator('[data-generated-view]')).toHaveCount(0);

    expect(
      await callTool(page, 'render', {
        title: 'First tier',
        root: {
          type: 'ol',
          props: { 'data-queue': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/0/output/queue' } },
              children: [{ type: 'li', children: [{ $item: '/title' }] }],
            },
          ],
        },
      }),
    ).toEqual({ shown: true });
    const view = page.locator('[data-generated-view]');
    await expect(view).toContainText(
      "Made by your browser's agent over WebMCP",
    );
    await expect(view.locator('[data-queue] li')).toHaveText(firstTier);
  });

  test('render takes data handed in with the call', async ({ page }) => {
    await page.goto('/rack/assistant');
    await toolsOffered(page, ['render']);
    await callTool(page, 'render', {
      title: 'Handed in',
      root: {
        type: 'p',
        props: { 'data-n': true },
        children: [{ $data: '/-1/output/n' }],
      },
      data: { n: 42 },
    });
    await expect(page.locator('[data-generated-view] [data-n]')).toHaveText(
      '42',
    );
  });
});
