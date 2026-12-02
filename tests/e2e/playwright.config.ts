import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs the real app in Chromium against the `sandbox` schema of the Supabase
 * project (docs/SANDBOX.md) — never `public`. `npm run dev:sandbox` sets
 * VITE_DB_SCHEMA=sandbox via .env.sandbox, and every test asserts the SANDBOX
 * banner before doing anything.
 *
 * Files are named *.e2e.ts so Vitest's default *.test/*.spec glob never picks them up.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: '../../test-results',
  use: {
    baseURL: 'http://localhost:3005',
    viewport: { width: 1366, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    // Use the machine's installed Edge (ships with Windows) — no `playwright install`
    // browser download needed. Override with PW_CHANNEL=chrome if preferred.
    channel: process.env.PW_CHANNEL || 'msedge',
  },
  webServer: {
    command: 'npm run dev:sandbox',
    url: 'http://localhost:3005',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
