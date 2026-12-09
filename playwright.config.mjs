import { defineConfig, devices } from '@playwright/test';

const artifact = process.env.VELSCOUR_TEST_ARTIFACT || process.cwd();
const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173/';

export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/game.spec.mjs', '**/release-smoke.spec.mjs'],
  // CI shards run on isolated runners; parallelize test assignment across
  // shards while keeping each runner serial to avoid browser rendering contention.
  fullyParallel: process.env.CI === 'true',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    headless: true,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    launchOptions: { args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'] },
  },
  webServer: {
    command: 'node tools/playwright/serve-artifact.mjs',
    url: 'http://127.0.0.1:4173/Velscour-PC/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: { VELSCOUR_TEST_ARTIFACT: artifact },
  },
});
