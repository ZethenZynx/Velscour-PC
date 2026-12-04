import { test, expect } from '@playwright/test';

test('stamped release boots to title screen with update controls available @release-smoke', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource: the server responded with a status of \d+/.test(message.text())) {
      errors.push(message.text());
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && new URL(response.url()).origin === new URL(page.url()).origin) {
      errors.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });

  await page.addInitScript(() => { window.VELSCOUR_TEST_MENU = true; });
  await page.goto('/Velscour-PC/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await expect(page).toHaveTitle(/Velscour/i);
  await expect(page.locator('#loading')).toHaveClass(/hidden/, { timeout: 45_000 });
  const buildId = await page.locator('meta[name="velscour-build-id"]').getAttribute('content');
  expect(buildId).toBeTruthy();
  if (process.env.VELSCOUR_TEST_ARTIFACT) expect(buildId).toMatch(/^pages-[a-f0-9]{40}$/);
  await expect(page.getByRole('button', { name: /Heroes/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Check for Updates/i })).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});
