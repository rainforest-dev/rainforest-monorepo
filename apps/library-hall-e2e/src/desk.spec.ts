import { expect, type Page, test } from '@playwright/test';

import { MODEL_STAND_IN } from './support/model';
import { callTool, standInModelContext, toolsOffered } from './support/webmcp';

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
    // The agent's cursor went to the controls it worked.
    await expect(page.locator('[data-agent-cursor]')).toBeAttached();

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

  test('the assistant draws a view from ui-sdk parts, repairing one the server refused', async ({
    page,
  }) => {
    await ask(page, '給我一張館藏總覽');
    const view = page.locator('[data-generated-view]');
    await expect(
      view
        .locator('[data-page-agent-view]')
        .getByRole('heading', { name: '館藏總覽' }),
    ).toBeVisible();
    await expect(view.getByRole('cell', { name: '筆記本' })).toBeVisible();
    await expect(view.getByText('8', { exact: true })).toBeVisible();
    await expect(view.getByRole('tab', { name: '館別' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // The refused view shows as a failed tool, the repaired one as drawn.
    await expect(chat(page).locator('[data-tool="render"]')).toHaveText([
      '工具執行失敗',
      '做了一個畫面',
    ]);
    await expect(chat(page)).toContainText('我把館藏整理成一張總覽。');
    // The controls under the view are untouched, and the view closes.
    await expect(count(page)).toHaveText('8 項館藏');
    await page.getByRole('button', { name: '關閉產生的畫面' }).click();
    await expect(view).toHaveCount(0);
  });

  test('the assistant draws a view as it writes it, outlined, then fills it in', async ({
    page,
  }) => {
    await ask(page, '幫我做一份早報');
    const drawn = page.locator('[data-generated-view] [data-page-agent-view]');
    // The heading is on the page while the model is still writing the list below it.
    await expect(drawn).toHaveAttribute('data-phase', 'drawing');
    await expect(
      drawn.getByRole('heading', { name: '今日早報' }),
    ).toBeVisible();
    await expect(drawn).toHaveAttribute('data-phase', 'done');
    await expect(drawn.getByRole('listitem')).toHaveText([
      'Copper Tides',
      '冬季筆記',
      '海的地圖',
    ]);
    await expect(chat(page)).toContainText('早報做好了。');
    // The steps fold into one footprint line that points at the view.
    const print = chat(page).locator('[data-footprint]').last();
    await expect(print.locator('[data-footprint-summary]')).toHaveText(
      '做了一個畫面',
    );
    await expect(
      chat(page).getByRole('button', { name: '看畫面 →' }),
    ).toBeVisible();
    // Any named part can be asked about straight from the view.
    await drawn.locator('[data-view-node="lede"]').hover();
    await page.locator('[data-view-ask]').click();
    await expect(chat(page).locator('[data-picked]')).toContainText(
      '關於 lede',
    );
    await expect(
      chat(page).getByRole('textbox', { name: '傳訊息給助理' }),
    ).toBeFocused();
  });

  test('the reader picks one part of a view, and the assistant proposes a change to it alone', async ({
    page,
  }) => {
    await ask(page, '幫我做一份早報');
    const drawn = page.locator('[data-generated-view] [data-page-agent-view]');
    await expect(drawn).toHaveAttribute('data-phase', 'done');
    const lede = drawn.locator('[data-view-node="lede"]');
    const before = '館裡今天有三本書、兩本筆記本等你翻開。';
    const pick = async () => {
      await page
        .locator('[data-generated-view]')
        .getByRole('button', { name: '只改一塊' })
        .click();
      await lede.click();
      await expect(lede).toHaveAttribute('data-view-mark', 'picked');
      await expect(chat(page).locator('[data-picked]')).toContainText(
        '關於 lede',
      );
      await ask(page, '這段改短一點');
    };

    await pick();
    // The old lede stays, marked, while the change is written; then the change takes its place.
    await expect(lede).toHaveAttribute('data-view-mark', 'proposal');
    await expect(lede).toHaveText('今天三本書等你翻開。');
    await expect(
      drawn.getByRole('heading', { name: '今日早報' }),
    ).toBeVisible();
    await expect(chat(page).locator('[data-about]').last()).toContainText(
      'lede',
    );
    await expect(chat(page).locator('[data-tool="render_patch"]')).toHaveText([
      '改了畫面的一塊',
    ]);
    await page.getByRole('button', { name: '保留原本的' }).click();
    await expect(lede).toHaveText(before);
    await expect(lede).not.toHaveAttribute('data-view-mark');

    await pick();
    await page.getByRole('button', { name: '套用' }).click();
    await expect(lede).toHaveText('今天三本書等你翻開。');
    await expect(lede).not.toHaveAttribute('data-view-mark');
  });

  test('a view the model could not finish leaves the last good one standing, with a retry', async ({
    page,
  }) => {
    await ask(page, '幫我做一份早報');
    const drawn = page.locator('[data-generated-view] [data-page-agent-view]');
    await expect(drawn).toHaveAttribute('data-generation', 'idle');
    await ask(page, '畫一個拼錯的元件');
    await expect(chat(page)).toContainText('這次沒畫成。');
    await expect(drawn).toHaveAttribute('data-generation', 'failed');
    await expect(
      drawn.getByRole('heading', { name: '今日早報' }),
    ).toBeVisible();
    const failed = page.locator('[data-view-failed]');
    await expect(failed).toContainText('這次沒有完成，畫面保留上一版。');
    // A retry asks again; the scripted model fails the same way, and the paper still stands.
    await failed.getByRole('button', { name: '再試一次' }).click();
    await expect(drawn).toHaveAttribute('data-generation', 'failed');
    await expect(
      drawn.getByRole('heading', { name: '今日早報' }),
    ).toBeVisible();
  });

  test('the assistant draws a 3D scene with three.js parts', async ({
    page,
  }) => {
    await ask(page, '用立體的方式給我看');
    const view = page.locator('[data-generated-view]');
    await expect(
      view
        .locator('[data-page-agent-view]')
        .getByRole('heading', { name: '立體館藏' }),
    ).toBeVisible();
    await expect(view.locator('[data-page-agent-scene] canvas')).toBeVisible();
    await expect(chat(page).locator('[data-tool="render"]')).toHaveText([
      '做了一個畫面',
    ]);
    await expect(chat(page)).toContainText('我把館藏疊成兩根會轉的柱子。');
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

test.describe('the desk over WebMCP', () => {
  test("a browser's own agent searches the library and draws the hits", async ({
    page,
  }) => {
    await standInModelContext(page);
    await page.goto('/desk');
    await toolsOffered(page, [
      'render',
      'search_library',
      'ui_sdk_docs',
      'act',
    ]);

    const found = (await callTool(page, 'search_library', {
      query: 'tides',
    })) as { results: { title: string }[] };
    expect(found.results.map((hit) => hit.title)).toEqual(['Copper Tides']);

    expect(
      await callTool(page, 'render', {
        title: '潮汐',
        root: {
          type: 'ul',
          props: { 'data-hits': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/0/output/results' } },
              children: [{ type: 'li', children: [{ $item: '/title' }] }],
            },
          ],
        },
      }),
    ).toEqual({ shown: true });
    const view = page.locator('[data-generated-view]');
    await expect(view).toContainText('瀏覽器的 agent 透過 WebMCP 產生的畫面');
    await expect(view.locator('[data-hits] li')).toHaveText(['Copper Tides']);
  });
});
