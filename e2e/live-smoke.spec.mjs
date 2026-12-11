import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { window.VELSCOUR_TEST_MENU = true; });
});
test('live Pages serves a stamped build and boots without local resource failures @loot', async ({ page }) => {
  const errors = [];
  const excludedThirdPartyFailures = [];
  const siteOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL || 'https://zethenzynx.github.io/Velscour-PC/').origin;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // Chromium can emit opaque net::ERR_FAILED after a failed request. The
    // requestfailed listener below classifies it by URL so same-origin errors
    // remain fatal and external API failures are recorded explicitly.
    if (/^Failed to load resource: the server responded with a status of \d+/.test(message.text())) return;
    if (message.text() === 'Failed to load resource: net::ERR_FAILED') return;
    if (/^Access to fetch at 'https:\/\/api\.github\.com\/repos\/ZethenZynx\/Velscour-PC\/commits(?:\?[^']*)?' from origin 'https:\/\/zethenzynx\.github\.io' has been blocked by CORS policy: Permission was denied for this request to access the `loopback` address space\.$/.test(message.text())) {
      excludedThirdPartyFailures.push(`Browser blocked the external GitHub commits feed: ${message.text()}`);
      return;
    }
    errors.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    const failure = `Failed ${request.url()}${request.failure()?.errorText ? ` (${request.failure().errorText})` : ''}`;
    if (url.origin === siteOrigin) errors.push(failure);
    else excludedThirdPartyFailures.push(failure);
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    const url = new URL(response.url());
    if (url.origin === siteOrigin) errors.push(`HTTP ${response.status()} ${response.url()}`);
    else excludedThirdPartyFailures.push(`HTTP ${response.status()} ${response.url()}`);
  });
  await page.goto('./', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await expect(page).toHaveTitle(/Velscour/i);
  await expect(page.locator('#loading')).toHaveClass(/hidden/, { timeout: 45_000 });
  const buildId = await page.locator('meta[name="velscour-build-id"]').getAttribute('content');
  expect(buildId).toMatch(/^pages-[a-f0-9]{40}$/);
  if (process.env.GITHUB_SHA) expect(buildId).toBe(`pages-${process.env.GITHUB_SHA.toLowerCase()}`);
  await expect(page.getByRole('button', { name: /Heroes/ })).toBeVisible();
  const updateCheck = page.getByRole('button', { name: /Check for Updates/i });
  await expect(updateCheck).toBeVisible();
  await updateCheck.click();
  await expect(page.locator('.dialog-box h2')).toHaveText(/Game Up to Date|GitHub Pages Update Available/, { timeout: 20_000 });
  const updateState = await page.evaluate(async (id) => {
    const { getGameUpdateStatus } = await import(`./src/game/updater.js?v=${id}`);
    return getGameUpdateStatus();
  }, buildId);
  expect(updateState.deployedBuildId).toBe(buildId);
  expect(['latest', 'available']).toContain(updateState.status);
  if (excludedThirdPartyFailures.length) console.log('Excluded third-party responses (recorded; not game asset failures):', JSON.stringify(excludedThirdPartyFailures));
  expect(errors, errors.join('\n')).toEqual([]);
});
