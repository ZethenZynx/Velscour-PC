// Regression coverage for the runtime errors reported in Pages build bf86030.
// Requires the game served at BASE_URL and Playwright installed in the runner.
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1280, height: 800 });
  try {
    await page.evaluate(async () => {
      const { G } = window.VELSCOUR;
      const { itemIcon } = await import('/src/game/loot.js');
      const { rollItem } = await import('/src/data/items.js');
      const { kill, hit } = await import('/src/game/combat.js');
      const { World } = await import('/src/game/world.js');
      const paladin = (await import('/src/game/sigs/paladin.js')).default;
      const slots = ['weapon','offhand','head','shoulders','body','bracers','hands','belt','cloak','legs','feet','ring','necklace','trinket'];
      const failures = [];
      G.settings ||= {};
      G.settings.gore = 0;
      let rendered = 0;
      for (let tier = 0; tier < 20; tier++) for (const slot of slots) {
        const item = rollItem(100, { slot, equipmentTier: tier, maxEquipmentTier: 19, generic: true }) || {
          uid:`runtime-${slot}-${tier}`, type:'gear', slot, equipmentTier:tier, tier:0, ilvl:100, affixes:[], gems:[], sockets:0,
        };
        item.artId = `equipment:${slot}:universal:legacy-runtime-${tier}`;
        item.icon = undefined;
        item.tier = tier >= 10 ? 999 : tier;
        const canvas = itemIcon(item, 40);
        if (!canvas || !(canvas.width > 0) || !(canvas.height > 0) || typeof canvas.getContext !== 'function') failures.push(`${slot}/tier-${tier}: invalid fallback canvas`);
        rendered++;
      }
      const invalidArtwork = rollItem(45, { slot: 'bracers', equipmentTier: 8, maxEquipmentTier: 19, generic: true });
      invalidArtwork.icon = 'not-a-registered-sprite';
      invalidArtwork.artId = 'not-a-valid-art-id';
      const invalidCanvas = itemIcon(invalidArtwork, 40);
      if (!invalidCanvas || !(invalidCanvas.width > 0) || !(invalidCanvas.height > 0)) failures.push('invalid artwork identifier did not render');

      const world = new World('town', {});
      const hero = { isPlayer: true, team: 'player', x: 20, y: 20, world, st: { legendary: {}, markManaOnKill: 0 }, maxHp: 100, hp: 100 };
      world.player = hero; G.world = world; G.player = hero;
      const liveTarget = { team: 'enemy', x: 21, y: 20, r: 0.4, hp: 1, maxHp: 1, world, affixes: [], noLoot: true, rank: 'normal', dmg: 1 };
      world.add(liveTarget);
      world.rebuildGrid();
      paladin.fire(hero, { runes: 7, ready: true });
      const hammer = world.hazards.find((hazard) => hazard.constructor?.name === 'Hammer');
      if (!hammer) failures.push('Paladin Judgement did not create its hammer hazard');
      else hammer.update(0.6);
      if (!liveTarget.dead) failures.push('lethal Paladin Judgement did not complete enemy death');

      const detachedTarget = { team: 'enemy', x: 0, y: 0, hp: 1, maxHp: 1, world: null, affixes: ['fiery'], noLoot: true, rank: 'normal', dmg: 1 };
      kill(detachedTarget, null, {});
      if (!detachedTarget.dead) failures.push('detached fiery target death did not complete safely');
      const stale = { team: 'enemy', hp: 10, maxHp: 10, world: null };
      if (hit(hero, stale, 1) !== 0) failures.push('stale cross-transition target accepted a delayed hit');

      G.ui.__equipmentRuntimeResult = { rendered, failures, hammerDebug: { targetHp: liveTarget.hp, targetDead: liveTarget.dead, targetWorld: liveTarget.world === world, hammer: hammer && [hammer.x, hammer.y, hammer.t], candidates: world.hostiles('player', 20, 20, 9).length, power: hero.skillDamage ? 'skillDamage' : 'no-skillDamage' } };
    });
    const result = await page.evaluate(() => window.VELSCOUR.G.ui.__equipmentRuntimeResult);
    if (result.failures.length) throw new Error(result.failures.join('\n') + '\n' + JSON.stringify(result.hammerDebug));
    console.log(`Equipment runtime: ${result.rendered} category/tier icons, invalid art IDs, lethal hit and detached death passed`);
    report(errors);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
