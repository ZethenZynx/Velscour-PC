import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { window.VELSCOUR_TEST_MENU = true; });
});
test('live Pages serves a stamped build and boots without local resource failures', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('response', (response) => {
    const origin = new URL(page.url() || 'https://zethenzynx.github.io').origin;
    if (response.status() >= 400 && new URL(response.url()).origin === origin) errors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  await page.goto('./', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await expect(page).toHaveTitle(/Velscour/i);
  await expect(page.locator('#loading')).toHaveClass(/hidden/, { timeout: 45_000 });
  expect(await page.locator('meta[name="velscour-build-id"]').getAttribute('content')).toMatch(/^pages-[a-f0-9]{40}$/);
  await expect(page.getByRole('button', { name: /Heroes/ })).toBeVisible();
  const updateCheck = page.getByRole('button', { name: /Check for Updates/i });
  await expect(updateCheck).toBeVisible();
  await updateCheck.click();
  await expect(page.locator('.dialog-box h2')).toHaveText(/Game Up to Date|GitHub Pages Update Available|Unable to Check for Updates/, { timeout: 20_000 });
  expect(errors, errors.join('\n')).toEqual([]);
});
