import { test, expect } from '@playwright/test';

test('ranked potion artwork loads with alpha and rank-specific icons @potions @ui', async ({ page }) => {
  test.setTimeout(60_000);
  const requested = new Map();
  page.on('request', (request) => {
    const url = new URL(request.url());
    const match = /\/assets\/ui\/potions\/(hp|mp|rejuv|fury)\/rank-(\d{2})\.png$/.exec(url.pathname);
    if (match) requested.set(`${match[1]}:${Number(match[2])}`, request.url());
  });
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') failures.push(message.text()); });
  await page.goto('/Velscour-PC/', { waitUntil: 'domcontentloaded' });
  const gate = page.locator('.title-gate');
  if (await gate.isVisible().catch(() => false)) await gate.click();
  try { await expect(page.locator('#loading')).toHaveClass(/hidden/, { timeout: 30_000 }); }
  catch { throw new Error(`Game startup remained blocked: ${JSON.stringify(failures)}`); }

  const rendered = await page.evaluate(async () => {
    const art = await import('./src/core/assets.js');
    const data = await import('./src/data/potions.mjs');
    const outputs = {};
    for (const kind of data.POTION_KINDS) for (const rank of [1, 10, 19, 20]) {
      // Invoke the game's real lazy icon path; it uses the stamped image URL and cache.
      art.potionIcon(kind, 48, rank);
      outputs[`${kind}:${rank}`] = { name: data.potionName(kind, rank), description: data.potionDescription(kind, rank) };
    }
    return outputs;
  });
  await expect.poll(() => requested.size, { timeout: 20_000 }).toBe(16);
  const responseResults = await Promise.all([...requested.entries()].map(async ([key, url]) => {
    const response = await page.request.get(url);
    if (!response.ok()) return { key, status: response.status(), valid: false };
    const bytes = await response.body();
    const result = await page.evaluate(async ({ url }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 96;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, 96, 96).data;
      let clear = false, visible = false;
      for (let i = 3; i < pixels.length; i += 4) { if (pixels[i] === 0) clear = true; if (pixels[i] > 0) visible = true; }
      return { width: image.naturalWidth, height: image.naturalHeight, clear, visible };
    }, { url });
    return { key, status: response.status(), size: bytes.length, ...result };
  }));
  const loaded = await page.evaluate(async () => {
    const { potionIcon } = await import('./src/core/assets.js');
    await new Promise((resolve) => setTimeout(resolve, 50));
    return Object.fromEntries(['hp', 'mp', 'rejuv', 'fury'].map((kind) => [kind, [10, 20].map((rank) => potionIcon(kind, 48, rank).toDataURL())]));
  });
  expect(Object.keys(rendered)).toHaveLength(16);
  expect(responseResults).toHaveLength(16);
  expect(responseResults.every((item) => item.status === 200 && item.width === 96 && item.height === 96 && item.clear && item.visible)).toBeTruthy();
  for (const [kind, icons] of Object.entries(loaded)) expect(icons[0], `${kind} rank art is distinct`).not.toBe(icons[1]);
  expect(rendered['hp:20'].name).toContain('XX');
  expect(rendered['hp:20'].description).toContain('64%');
  expect(failures).toEqual([]);
});
