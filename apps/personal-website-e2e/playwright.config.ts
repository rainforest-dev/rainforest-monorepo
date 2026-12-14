import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

// A port per checkout, so two worktrees can run the suite side by side.
const portForCheckout = (root: string) =>
  40_000 +
  ([...root].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) >>> 0, 0) %
    10_000);

const port =
  Number(process.env['WEBSITE_E2E_PORT']) || portForCheckout(workspaceRoot);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  // One dev server compiles each page on first request; parallel workers only race it.
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // The PWA service worker is on in dev; keep it from serving cached pages between tests.
    serviceWorkers: 'block',
  },
  // The dev server, not a build: the site deploys with the Vercel adapter, which has no
  // local preview, and CLAUDE.md asks for dev-server checks on this app anyway.
  webServer: {
    // `nx dev` builds the workspace libraries the site imports first (`^build`).
    command: `pnpm exec nx dev personal-website -- --port ${port} --ignore-lock`,
    url: baseURL,
    reuseExistingServer: false,
    cwd: workspaceRoot,
    timeout: 180_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
