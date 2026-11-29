// Browser integration coverage for castSkill's real player projectile path.
// Run with the game served from the repository root on BASE_URL (default :8123).
const assert = require('node:assert/strict');
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame();
  try {
    const result = await page.evaluate(async () => {
      const { G, game } = window.VELSCOUR;
      const { CLASS_SKILLS } = await import('/src/data/skills.js');
      const { BIOME_BY_ID } = await import('/src/data/biomes.js');
      const { castSkill } = await import('/src/game/skillrun.js');
      const { Projectile } = await import('/src/game/hazards.js');
      await game.newChar('ranger', 'Projectile angle regression');
      document.querySelectorAll('.screen').forEach((screen) => screen.remove());
      G.ui.modalCount = 0;
      G.godMode = true;
      game.buildDungeon(8, BIOME_BY_ID.catacombs);
      const p = G.player, w = G.world;
      const quickShot = CLASS_SKILLS.ranger.find((skill) => skill.id === 'ranger.0.0');
      const multishot = CLASS_SKILLS.ranger.find((skill) => skill.id === 'ranger.0.1');
      const clear = () => { w.hazards = w.hazards.filter((hazard) => !(hazard instanceof Projectile && hazard.src === p)); };
      const fire = (skill, dx, dy, statBonus = 0, multiplicity = 0) => {
        clear(); p.st.extraProj = statBonus; p.augFor = () => multiplicity ? { multiply: multiplicity } : null;
        castSkill(p, skill, 1, p.x + dx, p.y + dy);
        return w.hazards.filter((hazard) => hazard instanceof Projectile && hazard.src === p && hazard.skin === skill.name);
      };
      const errors = [];
      const cases = [
        { name: 'mouse aim east-north', dx: 5, dy: 1 },
        { name: 'automatic target west-north', dx: -4, dy: 3 },
        { name: 'controller aim east-south', dx: 2, dy: -5 },
      ];
      for (const mode of cases) {
        const aim = Math.atan2(mode.dy, mode.dx);
        for (const [bonus, multiplicity] of [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1]]) {
          const shots = fire(quickShot, mode.dx, mode.dy, bonus, multiplicity);
          const expected = 1 + bonus + (multiplicity ? 1 : 0);
          if (shots.length !== expected) errors.push(`${mode.name}: expected ${expected} shots, got ${shots.length}`);
          if (!shots.some((shot) => Math.abs(Math.atan2(Math.sin(shot.ang - aim), Math.cos(shot.ang - aim))) < 1e-8)) {
            errors.push(`${mode.name}: center projectile lost its target direction at bonuses ${bonus}+${multiplicity}`);
          }
        }
      }

      const native = fire(multishot, 4, 1, 0, 0).map((shot) => shot.ang);
      const extended = fire(multishot, 4, 1, 2, 0).map((shot) => shot.ang);
      if (native.length !== 5 || extended.length !== 7) errors.push(`native multishot count changed (${native.length} -> ${extended.length})`);
      for (let i = 0; i < native.length; i++) if (Math.abs(native[i] - extended[i]) > 1e-8) errors.push(`native Multishot direction ${i} moved after adding bonuses`);
      if (errors.length) throw new Error(errors.join('; '));
      return { checked: cases.length * 7 + 1, classes: ['ranger'], nativePattern: native.length, stackedPattern: extended.length };
    });
    console.log(`PASS: production castSkill path verified ${result.checked} aimed casts (mouse, target, controller vectors), bonus counts 0–4, Multiplicity stacking, and stable native Multishot directions.`);
    if (errors.length) report(errors);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
