import { expect, type Page, test } from '@playwright/test';

const root = (page: Page) => page.locator('html');

const pickTheme = async (page: Page, theme: 'system' | 'light' | 'dark') => {
  const menu = page.locator('details[data-menu]').first();
  await menu.locator('summary').click();
  await menu.locator(`[data-theme-set="${theme}"]`).click();
  await expect(menu).not.toHaveAttribute('open', '');
};

test.describe('the theme switch', () => {
  test.use({ colorScheme: 'light' });

  // The portfolio pages carry the site shell, and with it the settings menu.
  test.beforeEach(async ({ page }) => {
    await page.goto('/portfolio');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('starts on system and follows the OS', async ({ page }) => {
    await expect(root(page)).toHaveAttribute('data-theme-pref', 'system');
    await expect(root(page)).not.toHaveAttribute('data-scheme', /.*/);
  });

  test('forces dark from the settings menu and keeps it on reload', async ({
    page,
  }) => {
    await pickTheme(page, 'dark');
    await expect(root(page)).toHaveAttribute('data-scheme', 'dark');
    await expect(root(page)).toHaveAttribute('data-theme-pref', 'dark');

    await page.reload();
    await expect(root(page)).toHaveAttribute('data-scheme', 'dark');
  });

  test('keeps the choice on the next page', async ({ page }) => {
    await pickTheme(page, 'dark');
    await page.goto('/zh/portfolio');
    await expect(root(page)).toHaveAttribute('data-scheme', 'dark');
  });

  test('going back to system drops the forced scheme', async ({ page }) => {
    await pickTheme(page, 'light');
    await expect(root(page)).toHaveAttribute('data-scheme', 'light');

    await pickTheme(page, 'system');
    await expect(root(page)).toHaveAttribute('data-theme-pref', 'system');
    await expect(root(page)).not.toHaveAttribute('data-scheme', /.*/);
  });
});
