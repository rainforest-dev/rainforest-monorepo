import { expect, type Page, test } from '@playwright/test';

import { MODEL_STAND_IN } from './support/model';

const count = (page: Page) => page.locator('[data-desk-count]');
const chat = (page: Page) => page.getByRole('complementary', { name: '助理' });

async function ask(page: Page, text: string) {
  await chat(page).getByRole('textbox', { name: '傳訊息給助理' }).fill(text);
  await chat(page).getByRole('button', { name: '送出' }).click();
}

test.describe('the desk', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/desk');
    // Six books and two notebooks; the rack is down.
    await expect(count(page)).toHaveText('8 項館藏');
  });

  test('narrows and regroups the shelves by hand', async ({ page }) => {
    await expect(page.locator('[data-card="chart"]')).toContainText('筆記本');

    await page.getByRole('combobox', { name: '館別' }).click();
    await page.getByRole('option', { name: '書', exact: true }).click();
    await expect(count(page)).toHaveText('6 項館藏');

    await page.getByRole('combobox', { name: '分組依據' }).click();
    await page.getByRole('option', { name: '作者或來源' }).click();
    await expect(page.locator('[data-card="chart"]')).toContainText(
      'Mara Quill',
    );

    await page.getByRole('searchbox', { name: '搜尋標題' }).fill('tides');
    await expect(count(page)).toHaveText('1 項館藏');

    await page.getByRole('radio', { name: '清單' }).click();
    await expect(
      page.getByRole('link', { name: '開啟 Copper Tides' }),
    ).toHaveAttribute('href', '/books?book=6');
  });

  test('the assistant works the page’s controls when asked to', async ({
    page,
  }) => {
    await ask(page, '只看筆記本，用清單顯示');

    await expect(chat(page).locator('[data-tool="snapshot"]')).toHaveText(
      '讀了這一頁',
    );
    await expect(chat(page).locator('[data-tool="act"]')).toHaveText(
      '調整了頁面',
    );
    await expect(chat(page)).toContainText('已經只顯示筆記本，並切換成清單。');

    await expect(page.getByRole('combobox', { name: '館別' })).toHaveText(
      '筆記本',
    );
    await expect(page.getByRole('radio', { name: '清單' })).toBeChecked();
    await expect(count(page)).toHaveText('2 項館藏');
    await expect(
      page.getByRole('link', { name: '開啟 Field Sketches' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /Copper Tides/ })).toHaveCount(
      0,
    );
  });

  test('the assistant searches the library on the server and answers from the hits', async ({
    page,
  }) => {
    await ask(page, '我有哪些跟潮汐有關的資料？');
    await expect(chat(page).locator('[data-tool="search_library"]')).toHaveText(
      '搜尋了圖書館',
    );
    await expect(chat(page)).toContainText('圖書館裡找到 1 筆：Copper Tides');
    // A search is not a change to the page.
    await expect(count(page)).toHaveText('8 項館藏');
  });

  test('the assistant draws a view, repairing one the server refused', async ({
    page,
  }) => {
    await ask(page, '給我一張館藏總覽');
    const view = page.locator('[data-generated-view]');
    await expect(view.getByRole('heading', { name: '館藏總覽' })).toBeVisible();
    await expect(view.getByRole('cell', { name: '筆記本' })).toBeVisible();
    await expect(view.getByText('8', { exact: true })).toBeVisible();
    // The refused view shows as a failed tool, the repaired one as drawn.
    await expect(chat(page).locator('[data-tool="show_view"]')).toHaveText([
      '工具執行失敗',
      '產生了畫面',
    ]);
    await expect(chat(page)).toContainText('我把館藏整理成一張總覽。');
    // The controls under the view are untouched, and the view closes.
    await expect(count(page)).toHaveText('8 項館藏');
    await page.getByRole('button', { name: '關閉產生的畫面' }).click();
    await expect(view).toHaveCount(0);
  });

  test('a generated view can hold a timeline behind tabs', async ({ page }) => {
    await ask(page, '用時間軸看館藏');
    const view = page.locator('[data-generated-view]');
    await expect(view.getByRole('tab', { name: '時間軸' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(view.getByText('2025', { exact: true })).toBeVisible();
    await view.getByRole('tab', { name: '清單' }).click();
    await expect(view.getByRole('tabpanel')).toContainText('Field notes');
    await expect(view.getByText('2025', { exact: true })).toBeHidden();
  });

  test('the assistant just answers when nothing needs doing, from the fallback model', async ({
    page,
  }) => {
    await ask(page, '這一頁可以做什麼？');
    await expect(chat(page)).toContainText('書桌可以依館別');
    await expect(chat(page).locator('[data-tool]')).toHaveCount(0);
    // The first model of the chain is down, so the reply names the second.
    await expect(chat(page).locator('[data-answered-by]')).toHaveText(
      `由 local/${MODEL_STAND_IN} 回答`,
    );
  });
});
