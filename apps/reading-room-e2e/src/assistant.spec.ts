import { expect, test } from '@playwright/test';

import { QUEUE } from './support/fixture-vault';
import { hideDevToolbar } from './support/phone';
import { resetVault } from './support/vault';

test.beforeEach(async ({ page }) => {
  resetVault();
  await hideDevToolbar(page);
});

test.describe('the reading room assistant', () => {
  test('reads the queue with the room tool and draws it from the result', async ({
    page,
  }) => {
    await page.goto('/rack');
    await page
      .getByRole('navigation', { name: 'Rack sections' })
      .getByRole('link', { name: 'Assistant' })
      .click();
    await expect(page).toHaveURL(/\/rack\/assistant$/);
    await expect(
      page
        .getByRole('navigation', { name: 'Rack sections' })
        .getByRole('link', { name: 'Assistant' }),
    ).toHaveAttribute('aria-current', 'page');

    const chat = page.getByRole('complementary', { name: 'Assistant' });
    const box = chat.getByRole('textbox', { name: 'Message the assistant' });
    const send = chat.getByRole('button', { name: 'Send' });
    await expect(async () => {
      await box.clear();
      await box.fill('List the first tier of the queue');
      await expect(send).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await send.click();

    const view = page.locator('[data-generated-view]');
    await expect(
      view.getByRole('heading', { name: 'First tier' }),
    ).toBeVisible();
    const firstTier = QUEUE.titles
      .filter(([tier]) => tier === 1)
      .slice(0, 3)
      .map(([, title]) => title);
    await expect(view.locator('[data-queue] li')).toHaveText(firstTier);
    await expect(chat.locator('[data-tool]')).toHaveText([
      'Read the queue',
      'Made a view',
    ]);
    await expect(chat).toContainText('Here is the first tier.');
  });
});
