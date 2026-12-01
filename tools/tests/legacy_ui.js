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
    const integration = await page.evaluate(async () => {
      const [{ AWARD_REGISTRY }, { LEGACY_CREATURES, LEGACY_ACHIEVEMENTS }, legacyUI, legacyGame, icons, affixes] = await Promise.all([
        import('/src/data/endgame-awards.js'),
        import('/src/data/legacy-achievements.mjs'),
        import('/src/ui/legacy.mjs'),
        import('/src/game/legacy.mjs'),
        import('/src/ui/icons.js'),
        import('/src/ui/dungeonaffixicons.js'),
      ]);
      const award = AWARD_REGISTRY.find((entry) => entry.rank === 1);
      const awardHidden = legacyGame.legacyAwardRecord(award.id).discovered === false;
      const imps = LEGACY_CREATURES.filter((entry) => entry.treasureImp);
      const impArtwork = imps.map((creature) => {
        const art = legacyUI.achievementArt({ collectionKind: 'creature', collectionId: creature.id, creature, discovered: false, hidden: true });
        return { id: creature.id, art };
      });
      const impAssets = await Promise.all(impArtwork.map(async ({ id, art }) => ({ id, ...art, ok: (await fetch('/' + art.src)).ok })));
      const buffFire = icons.buffIconURL({ id: 'shrine_fire', name: 'Shrine of Flame', description: 'Additional Fire damage', el: 'fire' });
      const affix = (await import('/src/data/dungeonaffixes.js')).DUNGEON_AFFIXES.find((entry) => /fire/i.test(`${entry.id} ${entry.name} ${entry.description}`));
      const semanticallyMatchedFireAffix = affixes.dungeonAffixIconURL({ id: 'test_fire_damage', name: 'Fire damage', category: 'Element', description: 'Additional Fire damage.' });
      const damageStat = { fire: 'fire', cold: 'cold', lightning: 'light', poison: 'poison', holy: 'holy', arcane: 'arcane', shadow: 'shadow' };
      const damageArt = Object.entries(damageStat).map(([element, statElement]) => {
        const stat = `combat.damage.${statElement}`;
        const entry = LEGACY_ACHIEVEMENTS.find((row) => row.requirement.stat === stat || row.requirement.stat.startsWith(`${stat}.`));
        const art = legacyUI.achievementArt(entry);
        return { element, kind: art.kind, skillElement: art.skill?.el || '' };
      });
      const audio = new AudioContext();
      const fanfares = await Promise.all([5, 10, 25, 50, 100, 250].map(async (points) => {
        const response = await fetch(`/assets/audio/legacy-celebrations/legacy-${points}.ogg`);
        if (!response.ok) return { points, ok: false };
        const bytes = await response.arrayBuffer();
        const buffer = await audio.decodeAudioData(bytes.slice(0));
        return { points, ok: true, duration: buffer.duration, channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate };
      }));
      await audio.close();
      return {
        awardId: award.id,
        awardHidden,
        awardCriteria: (await import('/src/data/legacy-award-criteria.mjs')).legacyAwardCriteria(award),
        impCount: imps.length,
        impAssets,
        buffFire,
        affixIcon: affix && affixes.dungeonAffixIconURL(affix),
        semanticallyMatchedFireAffix,
        damageArt,
        fanfares,
      };
    });
    if (!integration.awardHidden || !integration.awardCriteria || !integration.awardCriteria.trim()) throw new Error(`Award record setup failed: ${JSON.stringify(integration)}`);
    if (integration.impCount !== 20 || integration.impAssets.some((asset) => !asset.ok || !asset.src.includes('/treasure-imps/') || !asset.silhouette)) throw new Error(`Treasure Imp Legacy artwork did not resolve for every undiscovered variant: ${JSON.stringify(integration.impAssets)}`);
    if (!integration.buffFire.includes('/fire/') || !integration.semanticallyMatchedFireAffix.includes('/fire/') || !integration.affixIcon) throw new Error(`Shared fire art or accurate affix fallback was not selected: ${JSON.stringify({ buffFire: integration.buffFire, affixIcon: integration.affixIcon, semanticallyMatchedFireAffix: integration.semanticallyMatchedFireAffix })}`);
    const damageAliases = { fire: 'fire', cold: 'cold', lightning: 'light', poison: 'poison', holy: 'holy', arcane: 'arcane', shadow: 'shadow' };
    if (integration.damageArt.some((row) => row.kind !== 'skill' || row.skillElement !== damageAliases[row.element])) throw new Error(`Legacy damage accomplishments did not resolve to matching elemental skill artwork: ${JSON.stringify(integration.damageArt)}`);
    if (integration.fanfares.length !== 6 || integration.fanfares.some((audio) => !audio.ok || audio.channels !== 2 || audio.duration < audio.points / 250)) throw new Error(`Legacy celebration recordings failed to decode or had invalid audio properties: ${JSON.stringify(integration.fanfares)}`);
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
      if (run === 0) {
        await page.locator('.panel[data-panel="legacy"] [data-legacy-category="awards"]').click();
        const hiddenCard = page.locator('.panel[data-panel="legacy"] .legacy-collection-card.undiscovered').first();
        await hiddenCard.waitFor({ state: 'visible' });
        const concealed = await hiddenCard.evaluate((card) => ({
          text: card.textContent.trim(),
          identifyingData: !!card.dataset.collectionId || !!card.dataset.legacySelect,
          image: card.querySelector('img')?.getAttribute('src') || '',
          loaded: card.querySelector('img')?.complete && card.querySelector('img')?.naturalWidth > 0,
        }));
        if (concealed.text || concealed.identifyingData || !concealed.image.includes('assets/ui/legacy/award-silhouettes/')) throw new Error(`Undiscovered award revealed information beyond its silhouette: ${JSON.stringify(concealed)}`);
        await hiddenCard.locator('img').waitFor({ state: 'visible' });
        await page.waitForFunction((selector) => { const image = document.querySelector(selector); return !!image?.complete && image.naturalWidth > 0; }, '.panel[data-panel="legacy"] .legacy-collection-card.undiscovered img');
        if (!(await hiddenCard.locator('img').evaluate((image) => image.naturalWidth === 128 && image.naturalHeight === 128))) throw new Error('Award silhouette artwork did not load at the expected dimensions.');
        await page.evaluate(async (id) => (await import('/src/game/legacy.mjs')).recordLegacyAward(id), integration.awardId);
        await page.locator('.panel[data-panel="legacy"] [data-legacy-category="bestiary"]').click();
        await page.locator('.panel[data-panel="legacy"] [data-legacy-category="awards"]').click();
        const awardCard = page.locator(`.panel[data-panel="legacy"] [data-collection-id="${integration.awardId}"]`);
        await awardCard.waitFor({ state: 'visible' });
        await awardCard.click();
        const revealed = await page.locator('.panel[data-panel="legacy"] .legacy-detail').innerText();
        if (!revealed.includes('Rank 1') || !revealed.includes(integration.awardCriteria) || !revealed.includes('1 time')) throw new Error(`Earned award criteria, rank, and lifetime count were not shown: ${revealed}`);
      }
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
