import { expect, test } from '@playwright/test';

import { appPath, gotoLibrary } from './support/library';

test.describe('the books assistant', () => {
  test('reads the tags with the book tool and draws them from the result', async ({
    page,
  }) => {
    await gotoLibrary(page);
    await page.getByRole('link', { name: 'Assistant' }).click();
    // next dev compiles the page on its first visit.
    await expect(page).toHaveURL(new RegExp(`${appPath('/assistant')}$`), {
      timeout: 60_000,
    });
    const chat = page.getByRole('complementary', { name: 'Assistant' });
    await chat
      .getByRole('textbox', { name: 'Message the assistant' })
      .fill('List the tags');
    await chat.getByRole('button', { name: 'Send' }).click();

    const view = page.locator('[data-generated-view]');
    await expect(view.getByRole('heading', { name: 'Tags' })).toBeVisible();
    await expect(view.locator('[data-tags] li').first()).not.toBeEmpty();
    await expect(chat.locator('[data-tool]')).toHaveText([
      'Listed tags',
      'Made a view',
    ]);
    await expect(chat).toContainText('Here are the tags on the shelves.');
  });
});
