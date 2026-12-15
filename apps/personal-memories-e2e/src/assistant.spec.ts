import { expect, test } from '@playwright/test';

test.describe('the album assistant', () => {
  test('reads the album with its own tool and draws a view from the result', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: '助理' }).click();
    await expect(page).toHaveURL(/\/assistant$/);
    const chat = page.getByRole('complementary', { name: '助理' });
    await chat
      .getByRole('textbox', { name: '傳訊息給助理' })
      .fill('把每月的訊息做成表');
    await chat.getByRole('button', { name: '送出' }).click();

    const view = page.locator('[data-generated-view]');
    await expect(
      view.getByRole('heading', { name: '每月的訊息' }),
    ).toBeVisible();
    // One row per month of the fixture timeline, read from get_coverage, not copied.
    await expect(view.locator('tbody tr').first()).toHaveAttribute(
      'data-month',
      /^\d{4}-\d{2}$/,
    );
    await expect(chat.locator('[data-tool]')).toHaveText([
      '查了資料範圍',
      '做了一個畫面',
    ]);
    await expect(chat).toContainText('我把每個月的訊息和照片數做成了表。');
  });
});
