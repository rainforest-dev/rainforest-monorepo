import { expect, type Page, test } from '@playwright/test';

const card = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);

test.describe('the memories board', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/board');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('draws the starter board from the fixture timeline', async ({
    page,
  }) => {
    await expect(
      page.getByRole('heading', { name: '回憶看板', level: 2 }),
    ).toBeVisible();
    // The fixture timeline: 151 events from five people.
    await expect(card(page, 'total')).toContainText('151');
    await expect(card(page, 'people')).toContainText('5');
    await expect(card(page, 'by-author')).toContainText('Alice');
  });

  test('previews a request, and keeps it only once applied', async ({
    page,
  }) => {
    const cards = page.locator('[data-card]');
    await expect(card(page, 'total')).toBeVisible();
    const before = await cards.count();
    await page.getByRole('textbox', { name: '想怎麼改' }).fill('每月趨勢');
    await page.getByRole('button', { name: '送出' }).click();
    await expect(page.locator('[data-change="added"]')).toHaveCount(1);
    await page.getByRole('button', { name: '套用', exact: true }).click();
    await expect(page.locator('[data-change]')).toHaveCount(0);
    await expect(cards).toHaveCount(before + 1);
    // The applied board is saved, so a reload keeps the new card.
    await page.reload();
    await expect(cards).toHaveCount(before + 1);
  });
});
