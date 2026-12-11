import { expect, type Page, test } from '@playwright/test';

const card = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);

async function ask(page: Page, text: string) {
  await page.getByRole('textbox', { name: '想怎麼改' }).fill(text);
  await page.getByRole('button', { name: '送出' }).click();
}

test.describe('the desk', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/desk');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('draws every collection’s shelf as one board', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: '圖書館的書桌' }),
    ).toBeVisible();
    // Six books and two notebooks; the rack is down.
    await expect(card(page, 'total')).toContainText('8');
    await expect(card(page, 'books')).toContainText('6');
    await expect(card(page, 'notebooks')).toContainText('2');
    await expect(card(page, 'creators')).toContainText('4');
    await expect(card(page, 'top-creators')).toContainText('Mara Quill');
  });

  test('previews a requested card, and keeps it only once applied', async ({
    page,
  }) => {
    await ask(page, '最常見的作者或來源');
    const added = page.locator('[data-change="added"]');
    await expect(added).toContainText('各作者或來源的館藏');
    await expect(added).toContainText('Tobiah Fenn');

    await page.getByRole('button', { name: '套用', exact: true }).click();
    await expect(page.locator('[data-change]')).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole('button', { name: '選取「各作者或來源的館藏」' }),
    ).toBeVisible();
  });

  test('aims a request at the selected card, and discards it', async ({
    page,
  }) => {
    await page
      .getByRole('button', { name: '選取「最常出現的作者或來源」' })
      .click();
    await ask(page, '刪掉這張');
    await expect(card(page, 'top-creators')).toHaveAttribute(
      'data-change',
      'removed',
    );
    await page.getByRole('button', { name: '捨棄', exact: true }).click();
    await expect(card(page, 'top-creators')).not.toHaveAttribute(
      'data-change',
      /.+/,
    );
  });
});
