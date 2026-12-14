import { expect, type Page, test } from '@playwright/test';

const cards = (page: Page) => page.locator('[data-project-card]');
const notice = (page: Page) => page.locator('[data-portfolio-filter]');

const stacks = (page: Page, visible: boolean) =>
  cards(page).evaluateAll(
    (els, want) =>
      els
        .filter((el) => !(el as HTMLElement).hidden === want)
        .map((el) => (el.getAttribute('data-stack') ?? '').toLowerCase()),
    visible,
  );

const expectOnly = async (page: Page, tech: string) => {
  const shown = await stacks(page, true);
  const hidden = await stacks(page, false);
  expect(shown.length).toBeGreaterThan(0);
  expect(hidden.length).toBeGreaterThan(0);
  for (const stack of shown) expect(stack.split('|')).toContain(tech);
  for (const stack of hidden) expect(stack.split('|')).not.toContain(tech);
};

test.describe('the portfolio ?tech= filter', () => {
  for (const path of ['/portfolio', '/zh/portfolio']) {
    test(`narrows ${path} to one technology, any case`, async ({ page }) => {
      await page.goto(`${path}?tech=react`);
      await expect(notice(page)).toBeVisible();
      await expect(notice(page).locator('[data-filter-value]')).toHaveText(
        'React',
      );
      await expectOnly(page, 'react');
    });
  }

  test('shows every card without the parameter', async ({ page }) => {
    await page.goto('/portfolio');
    await expect(notice(page)).toBeHidden();
    expect(await stacks(page, false)).toEqual([]);
  });

  test('ignores a technology no card lists', async ({ page }) => {
    await page.goto('/portfolio?tech=cobol-on-mars');
    await expect(notice(page)).toBeHidden();
    expect(await stacks(page, false)).toEqual([]);
  });

  test('the notice link clears the filter', async ({ page }) => {
    await page.goto('/portfolio?tech=react');
    await notice(page).locator('[data-filter-clear]').click();
    await expect(page).toHaveURL(/\/portfolio\/?$/);
    await expect(notice(page)).toBeHidden();
    expect(await stacks(page, false)).toEqual([]);
  });
});
