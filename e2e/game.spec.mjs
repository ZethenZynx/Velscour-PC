import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { window.VELSCOUR_TEST_MENU = true; });
});

function watchBrowser(page) {
  const issues = [];
  page.on('pageerror', (error) => issues.push(`pageerror: ${error.stack || error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') issues.push(`console: ${message.text()}`); });
  page.on('requestfailed', (request) => { if (request.url().startsWith('http://127.0.0.1:4173/')) issues.push(`request failed: ${request.url()} ${request.failure()?.errorText || ''}`); });
  page.on('response', (response) => { if (response.status() >= 400 && response.url().startsWith('http://127.0.0.1:4173/')) issues.push(`HTTP ${response.status()}: ${response.url()}`); });
  return issues;
}

async function createIsolatedHero(page, name = `PW${Date.now().toString().slice(-7)}`) {
  await page.getByRole('button', { name: /Heroes/ }).click();
  await expect(page.locator('.class-card')).toHaveCount(19, { timeout: 15_000 });
  await page.locator('.class-card[data-id="paladin"]').click();
  await page.locator('.name-input').fill(name);
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.locator('#hud')).not.toHaveClass(/hidden/, { timeout: 45_000 });
  await expect(page.locator('#area-name')).not.toBeEmpty();
  return name;
}

test('boots, exercises an isolated character, and benchmarks Tessariel Keep @performance', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const issues = watchBrowser(page);
  await page.goto('/Velscour-PC/', { waitUntil: 'domcontentloaded' });
  try {
    await expect(page.locator('#loading')).toHaveClass(/hidden/, { timeout: 90_000 });
  } catch (error) {
    throw new Error(`${error.message}\nBrowser errors during startup:\n${issues.join('\n') || '(none captured)'}`);
  }
  await expect(page).toHaveTitle(/Velscour/i);
  await expect(page.locator('.title-screen')).toHaveClass(/title-ready/, { timeout: 30_000 });
  // Tests skip the cinematic intro, but still make its normally revealed menu visible.
  await page.locator('.title-screen').evaluate((screen) => screen.classList.add('title-lit'));
  await expect(page.getByRole('button', { name: /Check for Updates/i })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Recent Changes' })).toBeVisible();
  const buildId = await page.locator('meta[name="velscour-build-id"]').getAttribute('content');
  if (process.env.VELSCOUR_TEST_ARTIFACT) {
    expect(buildId).toMatch(/^pages-[a-f0-9]{40}$/);
    await page.getByRole('button', { name: /Check for Updates/i }).click();
    await expect(page.locator('.dialog-box h2')).toHaveText(/Game Up to Date|GitHub Pages Update Available|Unable to Check for Updates/, { timeout: 20_000 });
    await page.locator('.dialog-box button').last().click();
  } else expect(buildId).toBeTruthy();
  const badImages = await page.locator('img').evaluateAll((images) => images.filter((image) => image.getAttribute('src') && new URL(image.src).origin === location.origin && (!image.complete || image.naturalWidth === 0)).map((image) => image.src));
  expect(badImages, `local images failed to load: ${badImages.join(', ')}`).toEqual([]);
  const name = await createIsolatedHero(page);
  await expect(page.locator('#hud-buttons .hbtn')).toHaveCount(8);
  const characterButton = page.locator('#hud-buttons [data-act="character"]');
  await characterButton.click({ force: true });
  await expect(page.locator('.panel[data-panel="character"]')).toBeVisible();
  const equipped = page.locator('.eslot img').first();
  await expect(equipped).toBeVisible();
  const brokenGearArtwork = await page.locator('.eslot img').evaluateAll((images) => images.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.src));
  expect(brokenGearArtwork, `equipment artwork failed: ${brokenGearArtwork.join(', ')}`).toEqual([]);
  const before = await page.locator('.eslot img').count();
  await equipped.click({ button: 'right' });
  await expect(page.locator('.eslot img')).toHaveCount(before - 1);
  await page.locator('#hud-buttons [data-act="inventory"]').click({ force: true });
  await expect(page.locator('.panel[data-panel="inventory"]')).toBeVisible();
  const bagItem = page.locator('.bslot img').first();
  await expect(bagItem).toBeVisible();
  const equippedBefore = await page.locator('.eslot img').count();
  await bagItem.click({ button: 'right', force: true });
  await expect(page.locator('.eslot img')).toHaveCount(equippedBefore + 1);
  await page.locator('.panel[data-panel="inventory"] .panel-close').click({ force: true });
  await page.locator('.panel[data-panel="character"] .panel-close').click({ force: true });

  for (const [action, panel] of [['skills','tree'],['talents','talents'],['quest','quest'],['achievements','legacy']]) {
    const button = page.locator(`#hud-buttons [data-act="${action}"]`);
    await expect(button).toBeVisible(); await button.click({ force: true });
    await expect(page.locator(`.panel[data-panel="${panel}"]`)).toBeVisible();
    await page.locator(`.panel[data-panel="${panel}"] .panel-close`).click({ force: true });
  }
  await page.locator('#hud-buttons [data-act="contact"]').click({ force: true });
  await expect(page.locator('.velscour-contact-dialog')).toBeVisible();
  await expect(page.locator('#velscour-message')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('#hud-buttons [data-act="configuration"]').click({ force: true });
  await expect(page.locator('.settings-dialog')).toBeVisible();
  await page.locator('.settings-dialog [data-tab="hud"]').click({ force: true });
  await expect(page.locator('.settings-dialog [data-pane="hud"]')).toBeVisible();
  await page.keyboard.press('Escape');
  const metrics = await page.evaluate(async () => {
    const longTasks = [];
    try { new PerformanceObserver((list) => longTasks.push(...list.getEntries().map((entry) => Math.round(entry.duration)))).observe({ type: 'longtask', buffered: true }); } catch {}
    let uiMutations = 0;
    const uiObserver = new MutationObserver((records) => { uiMutations += records.length; });
    const uiRoots = [document.querySelector('#ui-panels'), document.querySelector('#hud')].filter(Boolean);
    for (const root of uiRoots) uiObserver.observe(root, { childList: true, subtree: true, characterData: true, attributes: true });
    const frames = [];
    await new Promise((resolve) => { const started = performance.now(); let previous = 0; const tick = (now) => { if (previous) frames.push(now - previous); previous = now; if (now - started < 5000) requestAnimationFrame(tick); else resolve(); }; requestAnimationFrame(tick); });
    frames.sort((a,b) => a-b); const p = (q) => +(frames[Math.min(frames.length-1,Math.floor(frames.length*q))]||0).toFixed(2);
    uiObserver.disconnect();
    return { frames: frames.length, p50Ms:p(.5), p95Ms:p(.95), p99Ms:p(.99), maxMs:p(1), longTaskCount:longTasks.length, longestTaskMs:Math.max(0,...longTasks), uiMutationRecords:uiMutations };
  });
  await testInfo.attach('town-performance.json', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
  // CI uses software rendering and can show large, host-dependent spikes. Keep the
  // measurement, but only fail on a near-freeze rather than a hardware SLA.
  expect(metrics.frames).toBeGreaterThan(30); expect(metrics.p99Ms).toBeLessThan(2000);
  const saved = await page.evaluate(async () => {
    const { G } = window.VELSCOUR; const ok = await G.game.autosave();
    const records = (await import('./src/game/save.js')).listSaves();
    return { ok, names: records.map((record) => record.name), id: G.char?.id };
  });
  expect(saved.ok).toBeTruthy(); expect(saved.names).toContain(name); expect(saved.id).toBeTruthy();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save & Quit' }).click({ force: true });
  await page.getByRole('button', { name: 'Save and Quit', exact: true }).click({ force: true });
  await expect(page.locator('.title-screen')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Heroes/ }).click({ force: true });
  await expect(page.locator('.class-card.has-hero[data-id="paladin"]')).toBeVisible();
  await page.locator('.class-card.has-hero[data-id="paladin"]').click({ force: true });
  await page.getByRole('button', { name: 'Play' }).click({ force: true });
  await expect(page.locator('#hud')).not.toHaveClass(/hidden/, { timeout: 45_000 });
  await expect(page.locator('#hud')).toContainText(name);
  const keepReady = await page.evaluate(async () => {
    const { G } = window.VELSCOUR;
    G.char.level = 100; G.char.deepest = 75; G.char.visitedAct4Town = true; G.char.lastTown = 'act4';
    await G.game.enterTessarielKeep();
    return G.world?.keep === true;
  });
  expect(keepReady).toBe(true);
  const keepMetrics = await page.evaluate(async () => {
    const { G } = window.VELSCOUR;
    let uiMutations = 0;
    const observer = new MutationObserver((records) => { uiMutations += records.length; });
    const panelRoot = document.querySelector('#ui-panels');
    if (panelRoot) observer.observe(panelRoot, { childList: true, subtree: true, characterData: true, attributes: true });
    const sample = async (milliseconds) => {
      const frames = [], longTasks = [];
      let perf;
      try { perf = new PerformanceObserver((list) => longTasks.push(...list.getEntries().map((entry) => Math.round(entry.duration)))); perf.observe({ type: 'longtask', buffered: true }); } catch {}
      const start = performance.now(); let previous = 0;
      await new Promise((resolve) => { const tick = (now) => { if (previous) frames.push(now - previous); previous = now; if (now - start < milliseconds) requestAnimationFrame(tick); else resolve(); }; requestAnimationFrame(tick); });
      perf?.disconnect(); frames.sort((a,b) => a-b); const q = (p) => +(frames[Math.min(frames.length - 1, Math.floor(frames.length * p))] || 0).toFixed(2);
      return { frames: frames.length, p50Ms: q(.5), p95Ms: q(.95), p99Ms: q(.99), maxMs: q(1), longTaskCount: longTasks.length, longestTaskMs: Math.max(0, ...longTasks) };
    };
    const idle = await sample(5000);
    G.ui.keep.open(); await new Promise((resolve) => setTimeout(resolve, 250));
    const interfaceOpen = await sample(5000);
    observer.disconnect();
    return { idle, interfaceOpen, uiMutationRecords: uiMutations };
  });
  await expect(page.locator('.keep-panel')).toBeVisible();
  expect(keepMetrics.idle.frames).toBeGreaterThan(30);
  expect(keepMetrics.interfaceOpen.frames).toBeGreaterThan(30);
  expect(keepMetrics.idle.p99Ms).toBeLessThan(2000);
  expect(keepMetrics.interfaceOpen.p99Ms).toBeLessThan(2000);
  await testInfo.attach('tessariels-keep-performance.json', { body: JSON.stringify(keepMetrics, null, 2), contentType: 'application/json' });
  expect(issues, issues.join('\n')).toEqual([]);
});
