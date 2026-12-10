import { expect, type Page, test } from '@playwright/test';

import { gotoLibrary, pane } from './support/library';
import { resetAppDb } from './support/reset-db';

test.beforeEach(() => resetAppDb());

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const row = (page: Page, platformKey: string) =>
  pane(page).locator(`[data-platform="${platformKey}"]`);

test.describe('deliveries', () => {
  test('Mark added shows at once, with URL and note in History', async ({
    page,
  }) => {
    await gotoLibrary(page, '/?book=41');
    await expect(row(page, 'kobo')).toContainText('Not added');
    await expect(row(page, 'kobo')).toHaveAttribute('data-slot', 'item');
    await expect(row(page, 'kobo')).toHaveAttribute('role', 'listitem');
    await row(page, 'kobo').getByRole('button', { name: 'Mark added' }).click();
    const dialog = page.getByRole('dialog', { name: 'Mark as added to Kobo' });
    await expect(
      dialog.getByText("Logs today's date. Both fields are optional."),
    ).toBeVisible();
    await dialog.getByLabel('Reference URL').fill('javascript:alert(1)');
    await dialog.getByLabel('Reference URL').press('Enter');
    await expect(
      dialog.getByText('Reference URL must start with http:// or https://'),
    ).toBeVisible();
    const errorId = await dialog
      .getByLabel('Reference URL')
      .getAttribute('aria-describedby');
    await expect(dialog.locator(`[id="${errorId}"]`)).toHaveAttribute(
      'data-slot',
      'field-error',
    );
    await expect(dialog.locator(`[id="${errorId}"]`)).toHaveAttribute(
      'role',
      'alert',
    );
    await expect(row(page, 'kobo')).toContainText('Not added');
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    await dialog
      .getByLabel('Reference URL')
      .fill('https://example.com/shelf/41');
    await dialog.getByLabel('Note').fill('first read');
    await dialog.getByLabel('Note').press('Enter');
    await expect(page.getByText('Logged Kobo')).toBeVisible();
    await expect(row(page, 'kobo')).toContainText(today());
    await expect(
      row(page, 'kobo').getByRole('button', { name: 'Log again' }),
    ).toBeVisible();
    await pane(page).getByText('History (1)').click();
    await expect(pane(page).getByText('first read')).toBeVisible();
    await expect(
      pane(page).getByRole('link', { name: 'https://example.com/shelf/41' }),
    ).toBeVisible();
  });

  test('History removes an event', async ({ page }) => {
    await gotoLibrary(page, '/?book=42');
    await row(page, 'notebooklm')
      .getByRole('button', { name: 'Mark added' })
      .click();
    await page
      .getByRole('dialog', { name: 'Mark as added to NotebookLM' })
      .getByRole('button', { name: 'Save' })
      .click();
    await pane(page).getByText('History (1)').click();
    await pane(page)
      .getByRole('button', { name: 'Remove NotebookLM event' })
      .click();
    await expect(row(page, 'notebooklm')).toContainText('Not added');
    await expect(pane(page).getByText(/History \(/)).toHaveCount(0);
  });

  test('Readwise Books sends an EPUB, and says why when it cannot', async ({
    page,
  }) => {
    await gotoLibrary(page, '/?book=41');
    await row(page, 'readwise-books')
      .getByRole('button', { name: 'Send EPUB' })
      .click();
    // The e2e server has no READWISE_TOKEN, so nothing leaves the machine.
    await expect(
      page.getByText('Delivery failed — READWISE_TOKEN is not set'),
    ).toBeVisible();
    await expect(row(page, 'readwise-books')).toContainText('Not added');
  });

  test('a book without an EPUB has no Send button', async ({ page }) => {
    await gotoLibrary(page, '/?book=46');
    await expect(row(page, 'readwise-books')).toContainText('Not added');
    await expect(
      row(page, 'readwise-books').getByRole('button', { name: 'Send EPUB' }),
    ).toHaveCount(0);
  });

  test('seeded deliveries show their date', async ({ page }) => {
    await gotoLibrary(page, '/?book=1');
    await expect(row(page, 'kobo')).toContainText('2026-09-01');
    await expect(row(page, 'readwise-reader')).toContainText('Not added');
  });

  test('delivery rows are separated by a visible divider', async ({ page }) => {
    await gotoLibrary(page, '/?book=1');
    const list = row(page, 'kobo').locator('xpath=..');
    const dividers = list.locator('[data-slot="item-separator"]');
    const rows = list.getByRole('listitem');
    const count = await rows.count();
    expect(count).toBeGreaterThan(1);
    await expect(dividers).toHaveCount(count);
    await expect(dividers.first()).toBeHidden();
    for (let i = 1; i < count; i++) {
      await expect(dividers.nth(i)).toBeVisible();
      const line = await dividers.nth(i).boundingBox();
      const above = await rows.nth(i - 1).boundingBox();
      expect(line?.height).toBe(1);
      expect(line?.y).toBe((above?.y ?? 0) + (above?.height ?? 0) - 1);
    }
    const color = await dividers
      .nth(1)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(color).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('Save shows a spinner and stays disabled while the request runs', async ({
    page,
  }) => {
    await gotoLibrary(page, '/?book=42');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/books/42/deliveries', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    await row(page, 'notebooklm')
      .getByRole('button', { name: 'Mark added' })
      .click();
    const dialog = page.getByRole('dialog', {
      name: 'Mark as added to NotebookLM',
    });
    await expect(dialog.locator('[data-slot="field"]')).toHaveCount(2);
    const save = dialog.getByRole('button', { name: 'Save' });
    await save.click();
    await expect(save).toBeDisabled();
    await expect(save.locator('[data-slot="spinner"]')).toBeVisible();
    release();
    await expect(page.getByText('Logged NotebookLM')).toBeVisible();
    await expect(row(page, 'notebooklm')).toContainText(today());
  });
});
