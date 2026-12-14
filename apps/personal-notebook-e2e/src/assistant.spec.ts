import { expect, test } from '@playwright/test';

test.describe('the notebooks assistant', () => {
  test('reads the notebooks with the notebook tool and draws them from the result', async ({
    page,
  }) => {
    await page.goto('/notebooks');
    // Enabled only once React has hydrated and seen the name (see notebooks.spec.ts).
    const field = page.getByLabel('Notebook name');
    const create = page.getByRole('button', { name: 'Create' });
    await expect(async () => {
      await field.clear();
      await field.fill('Assistant Log');
      await expect(create).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await create.click();
    await expect(page).toHaveURL(/\/notebooks\/\d+$/, { timeout: 30_000 });

    await page.getByRole('link', { name: 'Assistant' }).click();
    // next dev compiles the page on its first visit.
    await expect(page).toHaveURL(/\/notebooks\/assistant$/, {
      timeout: 60_000,
    });
    const chat = page.getByRole('complementary', { name: 'Assistant' });
    const box = chat.getByRole('textbox', { name: 'Message the assistant' });
    const send = chat.getByRole('button', { name: 'Send' });
    await expect(async () => {
      await box.clear();
      await box.fill('List the notebooks');
      await expect(send).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await send.click();

    const view = page.locator('[data-generated-view]');
    await expect(
      view.getByRole('heading', { name: 'Notebooks' }),
    ).toBeVisible();
    await expect(view.locator('[data-notebooks] li')).toContainText([
      'Assistant Log',
    ]);
    await expect(chat.locator('[data-tool]')).toHaveText([
      'Listed notebooks',
      'Made a view',
    ]);
    await expect(chat).toContainText('Here are the notebooks on the shelf.');
  });
});
