import { expect, test } from '@playwright/test';

test.describe('the library assistant on a phone', () => {
  test('is a sheet at three heights: tapped up a step, dragged down to a peek', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('[data-library-agent-toggle]').click();
    const sheet = page.locator('[data-library-agent]');
    await expect(sheet).toHaveAttribute('data-detent', 'half');
    const viewport = page.viewportSize()!;
    const half = (await sheet.boundingBox())!;
    expect(half.height).toBeGreaterThan(viewport.height * 0.5);
    expect(half.height).toBeLessThan(viewport.height * 0.7);

    const handle = page.getByRole('button', { name: '調整助理的高度' });
    await handle.click();
    await expect(sheet).toHaveAttribute('data-detent', 'full');

    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, viewport.height * 0.7, {
      steps: 8,
    });
    await page.mouse.up();
    await expect(sheet).toHaveAttribute('data-detent', 'peek');
    // At a peek the box to write in is still on screen.
    await expect(
      sheet.getByRole('textbox', { name: '傳訊息給助理' }),
    ).toBeInViewport();
  });
});
