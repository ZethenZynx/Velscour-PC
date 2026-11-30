const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1440, height: 900 });
  try {
    await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      const { newCharData } = await import('/src/game/save.js');
      const c = newCharData('ranger', 'Legacy Test');
      await game.loadClassPack('ranger');
      game.startChar(c, false);
    });
    await page.waitForSelector('#achievements-btn', { timeout: 20000 });
    for (let run = 0; run < 3; run++) {
      await page.locator('#achievements-btn').click();
      await page.waitForSelector('.panel[data-panel="legacy"]', { state: 'visible', timeout: 10000 });
      const checks = await page.locator('.panel[data-panel="legacy"]').evaluate((panel) => ({
        title: panel.querySelector('.panel-head h2')?.textContent,
        categoryCount: panel.querySelectorAll('[data-legacy-category]').length,
        summary: panel.querySelector('.legacy-window-summary')?.textContent,
        grid: !!panel.querySelector('.legacy-main-layout'),
      }));
      if (checks.title !== 'Legacy' || checks.categoryCount !== 17 || !checks.summary?.includes('Points') || !checks.grid) throw new Error(`Legacy panel content failed: ${JSON.stringify(checks)}`);
      await page.locator('.panel[data-panel="legacy"] .panel-close').click();
      await page.waitForSelector('.panel[data-panel="legacy"]', { state: 'detached' });
    }
    await page.keyboard.press('y');
    await page.waitForSelector('.panel[data-panel="legacy"]', { state: 'visible' });
    await page.keyboard.press('y');
    await page.waitForSelector('.panel[data-panel="legacy"]', { state: 'detached' });
  } finally {
    report(errors);
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
