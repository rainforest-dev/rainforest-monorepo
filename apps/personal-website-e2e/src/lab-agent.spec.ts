import { expect, test } from '@playwright/test';

type Registered = { name: string; annotations?: { readOnlyHint?: boolean } };

declare global {
  interface Window {
    __registered: Registered[];
  }
}

test.describe('/lab/agent', () => {
  test('lists exactly the tools the page registers, each with its kind', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__registered = [];
      Object.defineProperty(document, 'modelContext', {
        configurable: true,
        value: {
          registerTool: (tool: Registered) => {
            window.__registered.push(tool);
            return Promise.resolve();
          },
        },
      });
    });
    await page.goto('/lab/agent');

    const rows = page.locator('table tbody tr');
    await expect(rows.first()).toBeVisible();
    const listed = await rows.evaluateAll((trs) =>
      trs.map((tr) => {
        const [name, kind] = Array.from(tr.querySelectorAll('td'), (td) =>
          (td.textContent ?? '').trim(),
        );
        return `${name}:${kind === 'UI toggle' ? 'ui' : 'read'}`;
      }),
    );

    await expect
      .poll(() => page.evaluate(() => window.__registered.length))
      .toBe(listed.length);
    const registered = await page.evaluate(() =>
      window.__registered.map(
        (t) =>
          `${t.name}:${t.annotations?.readOnlyHint === false ? 'ui' : 'read'}`,
      ),
    );
    expect(registered).toEqual(listed);
    await expect(page.locator('[data-webmcp-status]')).not.toContainText(
      'does not expose WebMCP',
    );
  });

  test('says so in a browser without WebMCP', async ({ page }) => {
    await page.goto('/lab/agent');
    await expect(page.locator('[data-webmcp-status]')).toContainText(
      'does not expose WebMCP',
    );
  });

  test('serves the demo recording', async ({ page, request }) => {
    await page.goto('/lab/agent');
    const src = await page.locator('video').getAttribute('src');
    expect(src).toBeTruthy();
    const response = await request.get(src ?? '');
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('video/mp4');
  });
});
