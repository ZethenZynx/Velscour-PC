// Spell effects showcase (docs/SPELL_FX.md): the game stepped frame by frame, each effect shot at the moments that
// matter (anticipation, peak, dissipation) as close-ups, and laid out in contact sheets for review.
//   node tools/tests/spellfx.js fx [ids|all] [noshots]   # the 60 effects of gfx/spellfx.js by id (FX registry), on a pack
//   node tools/tests/spellfx.js skills [class:Skill Name,...]   # real casts of named skills (default: the showcase list)
//   node tools/tests/spellfx.js soak [secs]              # every effect fired over and over in a fight: errors, particle and effect counts
//   node tools/tests/spellfx.js clip [ids] [frames=48]       # every 2nd frame for a clip (timing: holds, hit-stop, swirl)
//   node tools/tests/spellfx.js stress [ids|all] [biome=void] [mobile]  # several effects at once, a monster telegraph among them (add 'mobile': phone layout)
// Shots: tools/tests/out/spellfx/<id>_<n>.png, sheets out/spellfx/sheet_<n>.png and out/spellfx/index.html.
const fs = require('fs');
const path = require('path');
const { openGame, report, OUT_DIR } = require('./harness');
const MODE = process.argv[2] || 'fx';
const ARG = process.argv[3] || 'all';
const NOSHOTS = process.argv.includes('noshots');
const DIR = path.join(OUT_DIR, 'spellfx');
fs.mkdirSync(DIR, { recursive: true });
// skills shot in 'skills' mode (the before/after for reworked visuals): class:name
const SHOWCASE = [
  'wizard:Fireball', 'wizard:Meteor', 'wizard:Chain Lightning', 'wizard:Lightning Bolt', 'wizard:Ball Lightning', 'wizard:Disintegrate Beam',
  'wizard:Inferno Beam', 'wizard:Frost Nova', 'wizard:Static Field', 'wizard:Combustion', 'gunner:Orbital Death Laser', 'gunner:Tactical Nuke',
  'paladin:Judgment Beam', 'paladin:Fist of the Heavens', 'necromancer:Blood Nova', 'necromancer:Bone Spirit', 'death_knight:Howling Blast',
  'wizard:Prismatic Refractor', 'totem_master:Thunderroot', 'totem_master:Storm Lattice', 'totem_master:Thunderhead', 'dragon_knight:Wyrmflame Serpent', 'carrion_witch:Rot Bolt',
];
let bad = 0;
const fail = (m) => { console.log('FAIL ' + m); bad++; };

(async () => {
  const MOBILE = process.argv.includes('mobile');
  const { browser, page, errors } = await openGame(MOBILE ? { width: 844, height: 390, mobile: true } : { width: 1280, height: 720 });
  const vp = page.viewportSize();
  if (process.env.SPELLFX === '0') await page.evaluate(() => { window.__spellfxOff = true; });
  // a quiet arena: the hero, a pack that stands still and never dies, the game advanced only when stepped
  const setup = (cls, biome = 'catacombs') => page.evaluate(async ([cls, biome]) => {
    const { G, game } = window.VELSCOUR;
    if (window.__realUpdate) game.update = window.__realUpdate;
    await game.newChar(cls, 'Showcase');
    document.querySelectorAll('.screen').forEach((s) => s.remove()); G.ui.modalCount = 0;
    const { BIOME_BY_ID } = await import('/src/data/biomes.js');
    G.godMode = true; G.settings.gore = 1; G.settings.dmgNumbers = false;
    // the level with the biggest open square (dungeons are rooms and corridors): the hero on its left, the pack ahead
    let spot = null, best = 0;
    for (let tries = 0; tries < 10; tries++) {
      game.buildDungeon(6, BIOME_BY_ID[biome] || BIOME_BY_ID.catacombs);
      spot = null; best = 0;
      const m = G.world.map, dp = new Int16Array(m.w * m.h);
      for (let y = 1; y < m.h; y++) for (let x = 1; x < m.w; x++) {
        if (!m.walkable(x + 0.5, y + 0.5)) continue;
        const v = 1 + Math.min(dp[(y - 1) * m.w + x], dp[y * m.w + x - 1], dp[(y - 1) * m.w + x - 1]);
        dp[y * m.w + x] = v;
        if (v > best || (v === best && !spot)) { best = v; spot = [x - v + 1.6, y - v / 2 + 1]; }
      }
      if (best >= 9) break;
    }
    await new Promise((r) => setTimeout(r, 300));
    const { CLASS_SKILLS } = await import('/src/data/skills.js');
    const p = G.player, w = G.world;
    for (const sk of CLASS_SKILLS[cls]) G.char.skills[sk.id] = 10;
    G.char.level = 40; p.recompute(); p.mana = p.maxMana = 99999;
    for (const c of w.creatures) if (c.team === 'enemy') c.dead = true;
    if (!spot) return 'no open spot';
    window.__room = best;
    p.x = spot[0]; p.y = spot[1];
    // a clean stage: no portal, chest, shrine or loot in the arena
    const far = (o) => Math.hypot(o.x - p.x - 3, o.y - p.y) > 9;
    w.portals = (w.portals || []).filter(far); w.chests = (w.chests || []).filter(far);
    if (w.shrines) w.shrines = w.shrines.filter(far);
    if (w.npcs) w.npcs = w.npcs.filter(far);
    const { camera } = await import('/src/core/view.js');
    G.settings.zoom = 1.6; camera.computeZoom();
    const upd = window.__realUpdate = window.__realUpdate || game.update.bind(game);
    window.__step = 0;
    game.update = (dt) => upd(window.__step > 0 ? (window.__step--, 1 / 60) : 0);
    camera.follow(p.x + 2, p.y - 0.4, 0, true);
    for (const id of ['#log', '#center-msg', '#hud']) { const e = document.querySelector(id); if (e) e.style.display = 'none'; }
    G.settings.lifeBars = false; G.settings.outlines = false;
    if (window.__spellfxOff) G.settings.spellFx = false; // SPELLFX=0: the plain looks, for before/after sheets
    return null;
  }, [cls, biome]);
  const pack = () => page.evaluate(async () => {
    const { G } = window.VELSCOUR, p = G.player, w = G.world;
    const { makeMonster } = await import('/src/game/monster.js');
    for (const c of w.creatures) if (c.team === 'enemy') c.dead = true;
    w.creatures = w.creatures.filter((c) => c.team !== 'enemy');
    const roster = w.biome.roster || ['skeleton'];
    const spots = [[3.4, -0.6], [4.4, 0.6], [3.2, 1.4], [5.2, -1.2], [5.6, 1.6], [2.6, -2.2]];
    spots.forEach(([dx, dy], k) => {
      const m = makeMonster(w, roster[k % roster.length], w.biome, 6, 'normal', p.x + dx, p.y + dy);
      m.maxHp = m.hp = 1e9; m.speed = 0; m.awake = true; m.atkCd = 999; m.cd = 999; w.add(m);
    });
    w.rebuildGrid();
  });
  const clean = () => page.evaluate(async () => {
    const { G } = window.VELSCOUR, p = G.player, w = G.world;
    const { effects, texts, particles, decals } = await import('/src/gfx/vfx.js');
    const { camera } = await import('/src/core/view.js');
    w.hazards.length = 0; effects.length = 0; texts.length = 0; particles.length = 0; decals.length = 0; w.loot.length = 0; p.channel = null;
    camera.shakeAmt = 0; G.flash = 0; G.hitStop = 0;
    camera.follow(p.x + 2, p.y - 0.4, 0, true);
  });
  const step = async (n) => { if (n <= 0) return; await page.evaluate((k) => { window.__step = k; }, n); await page.waitForFunction(() => window.__step === 0, null, { timeout: 60000 }); };
  const cw = 760, chh = 440;
  const clip = async (focus) => {
    const c = await page.evaluate(async (f) => { const { G } = window.VELSCOUR, p = G.player; const { camera } = await import('/src/core/view.js'); return camera.tileToScreen(p.x + (f ? f[0] : 2), p.y + (f ? f[1] : -0.4), 40); }, focus);
    return { width: cw, height: chh, x: Math.max(0, Math.min(vp.width - cw, c[0] - cw / 2)), y: Math.max(0, Math.min(vp.height - chh, c[1] - chh / 2 + 20)) };
  };
  const shots = []; // [{ id, name, cat, desc, files: [] }]

  if (MODE === 'skills') {
    const list = ARG === 'all' ? SHOWCASE : ARG.split(',');
    let cur = null;
    for (const entry of list) {
      const [cls, name] = entry.split(':');
      if (cls !== cur) { const e = await setup(cls); if (e) { fail(e); continue; } cur = cls; }
      await pack(); await clean();
      const info = await page.evaluate(async (name) => {
        const { G } = window.VELSCOUR, p = G.player, w = G.world;
        const { CLASS_SKILLS } = await import('/src/data/skills.js');
        const sk = CLASS_SKILLS[p.classId].find((s) => s.name === name);
        if (!sk) return { err: 'no skill ' + name };
        w.rebuildGrid();
        const t = w.creatures.find((c) => c.team === 'enemy' && !c.dead);
        p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.rage = 100;
        if (sk.kind === 'melee' || sk.kind === 'whirl') { const a = Math.atan2(t.y - p.y, t.x - p.x); p.x = t.x - Math.cos(a) * 1.1; p.y = t.y - Math.sin(a) * 1.1; } // in reach
        if (sk.kind === 'corpse') w.corpses.push({ x: t.x + 0.5, y: t.y, sprite: 'zombie', pal: {}, px: 2.3, scale: 1, t: 0, maxHp: 50, arch: 'zombie', level: 8 });
        const ok = p.tryUseSkill(sk, t.x, t.y, t);
        window.__aim = [t.x, t.y]; p.aim = [t.x, t.y];
        return { ok, kind: sk.kind, fx: sk.fx, el: sk.el, id: sk.id };
      }, name);
      if (info.err) { fail(info.err); continue; }
      // channels and whirls follow the mouse: park it on the target
      const tp = await page.evaluate(async () => { const { camera } = await import('/src/core/view.js'); return camera.tileToScreen(window.__aim[0], window.__aim[1], 20); });
      await page.mouse.move(tp[0], tp[1]);
      const id = 'skill_' + cls + '_' + name.replace(/\W+/g, '_');
      const files = [];
      let at = 0;
      for (const f of (process.env.AT ? process.env.AT.split(',').map(Number) : [6, 16, 30, 50])) {
        await step(f - at); at = f;
        if (!NOSHOTS) { const file = `${id}_${files.length}.png`; await page.screenshot({ path: path.join(DIR, file), clip: await clip() }); files.push(file); }
      }
      shots.push({ id, name: `${name} (${cls})`, cat: 'skill', desc: `${info.kind}/${info.el}/${info.fx}`, files });
      console.log(`${id}: ${JSON.stringify(info)}`);
    }
  } else if (MODE === 'clip') {
    // short clips for timing (the lightning's holds, hit-stop, the swirl of smoke): every 2nd frame at 60 fps for N frames;
    // tools/tests/out/spellfx/<id>_c00.png .. (assemble into a GIF / animated WebP: see docs/SPELL_FX.md)
    const N = +(process.argv.find((a) => a.startsWith('frames='))?.slice(7) || 48), every = 2;
    const reg = await page.evaluate(async () => { const { FX } = await import('/src/gfx/spellfx.js'); return Object.entries(FX).map(([id, f]) => ({ id, cls: f.cls || 'wizard', biome: f.biome || 'catacombs', focus: f.focus || null, name: f.name })); });
    let cur = null;
    for (const f of reg.filter((r) => ARG === 'all' || ARG.split(',').includes(r.id))) {
      const key = f.cls + '/' + f.biome;
      if (key !== cur) { const e = await setup(f.cls, f.biome); if (e) { fail(e); continue; } cur = key; }
      await pack(); await clean();
      const fp = await page.evaluate(async () => { const { G } = window.VELSCOUR; const { camera } = await import('/src/core/view.js'); const f = G.world.creatures.find((c) => c.team === 'enemy' && !c.dead) || G.player; return camera.tileToScreen(f.x, f.y, 20); });
      await page.mouse.move(fp[0], fp[1]);
      const err = await page.evaluate(async (id) => { const { G } = window.VELSCOUR, p = G.player, w = G.world; const { FX } = await import('/src/gfx/spellfx.js'); w.rebuildGrid(); try { FX[id].demo(w, p, w.creatures.filter((c) => c.team === 'enemy' && !c.dead)); } catch (e) { return e.message; } return null; }, f.id);
      if (err) { fail(`${f.id}: ${err}`); continue; }
      const c = await clip(f.focus);
      for (let i = 0; i < N / every; i++) { await step(every); await page.screenshot({ path: path.join(DIR, `${f.id}_c${String(i).padStart(2, '0')}.png`), clip: c }); }
      console.log(`clip ${f.id} ${N / every} frames`);
    }
  } else if (MODE === 'stress') {
    // a busy fight: several effects at once, a monster's telegraph among them (is the hostile one still readable?)
    const ids = ARG === 'all' ? ['meteor', 'forkbolt', 'frostfern', 'telegraph', 'enchant', 'bubbles', 'lattice'] : ARG.split(',');
    const biome = process.argv.find((a) => a.startsWith('biome='))?.slice(6) || 'void';
    const e = await setup('wizard', biome); if (e) fail(e);
    await pack(); await clean();
    const errs = await page.evaluate(async (ids) => {
      const { G } = window.VELSCOUR, p = G.player, w = G.world;
      const { FX } = await import('/src/gfx/spellfx.js');
      const out = [];
      w.rebuildGrid();
      for (const id of ids) { try { p.castLock = 0; p.cooldowns = {}; p.channel = null; FX[id].demo(w, p, w.creatures.filter((c) => c.team === 'enemy' && !c.dead)); } catch (err) { out.push(id + ': ' + err.message); } }
      return out;
    }, ids);
    if (errs.length) console.log('demo errors (class-bound demos):', errs.join('; '));
    const files = [];
    for (const [i, f] of [10, 26, 48].entries()) { await step(f - (i ? [10, 26, 48][i - 1] : 0)); const file = `stress${MOBILE ? '_mobile' : ''}_${biome}_${i}.png`; await page.screenshot({ path: path.join(DIR, file), clip: MOBILE ? undefined : await clip() }); files.push(file); }
    shots.push({ id: `stress${MOBILE ? '_mobile' : ''}_${biome}`, name: 'Busy fight: ' + ids.join(', '), cat: 'stress', desc: biome, files });
    console.log('stress shots', files.join(' '));
  } else if (MODE === 'fx' || MODE === 'soak') {
    const reg = await page.evaluate(async () => { const { FX } = await import('/src/gfx/spellfx.js'); return Object.entries(FX).map(([id, f]) => ({ id, name: f.name, cat: f.cat, cls: f.cls || 'wizard', biome: f.biome || 'catacombs', at: f.at || [8, 22, 44], desc: f.desc || '', uses: f.uses || '', focus: f.focus || null })); });
    const want = ARG === 'all' || MODE === 'soak' ? reg : reg.filter((r) => ARG.split(',').includes(r.id));
    if (MODE === 'soak') {
      // each class's effects fired over and over in a fight (the hero is that class: its demos cast its skills)
      const secs = +(process.argv[3] || 40), classes = [...new Set(reg.map((r) => r.cls))];
      for (const cls of classes) {
        const e = await setup(cls, 'catacombs'); if (e) { fail(e); continue; }
        await pack();
        const r = await page.evaluate(async ([secs, cls]) => {
          const { G, game } = window.VELSCOUR, p = G.player, w = G.world;
          if (window.__realUpdate) game.update = window.__realUpdate;
          const { FX } = await import('/src/gfx/spellfx.js');
          const { particles, effects } = await import('/src/gfx/vfx.js');
          const ids = Object.keys(FX).filter((id) => (FX[id].cls || 'wizard') === cls);
          let t = 0, k = 0, maxP = 0, maxE = 0, maxH = 0, worst = 0, errs = [];
          while (t < secs) {
            if (w.creatures.filter((c) => c.team === 'enemy' && !c.dead).length < 4) { // some demos kill: a fresh pack
              const { makeMonster } = await import('/src/game/monster.js');
              for (let i = 0; i < 6; i++) { const m = makeMonster(w, w.biome.roster[i % w.biome.roster.length], w.biome, 6, 'normal', p.x + 3 + (i % 3), p.y - 1 + (i >> 1) * 0.8); m.maxHp = m.hp = 1e9; m.speed = 0; m.awake = true; m.atkCd = m.cd = 999; w.add(m); }
              w.rebuildGrid();
            }
            if (Math.round(t * 30) % 9 === 0) {
              const id = ids[k++ % ids.length];
              p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.channel = null;
              try { FX[id].demo(w, p, w.creatures.filter((c) => c.team === 'enemy' && !c.dead)); } catch (e) { if (errs.length < 5) errs.push(id + ': ' + e.message); }
            }
            const t0 = performance.now();
            w.update(1 / 30); if (Math.round(t * 30) % 3 === 0) game.render();
            worst = Math.max(worst, performance.now() - t0);
            maxP = Math.max(maxP, particles.length); maxE = Math.max(maxE, effects.length); maxH = Math.max(maxH, w.hazards.length);
            t += 1 / 30;
            if (Math.round(t * 30) % 30 === 0) await new Promise((r) => setTimeout(r, 0));
          }
          return { cls, ids: ids.length, fired: k, maxP, maxE, maxH, worst: +worst.toFixed(1), errs };
        }, [secs / classes.length * 3, cls]);
        console.log('soak', JSON.stringify(r));
        if (r.errs.length) fail(cls + ': ' + r.errs.join('; '));
        if (r.maxE > 600) fail('effects pile up: ' + r.maxE);
      }
    } else {
      let cur = null;
      for (const f of want) {
        const key = f.cls + '/' + f.biome;
        if (key !== cur) { const e = await setup(f.cls, f.biome); if (e) { fail(e); continue; } cur = key; }
        await pack(); await clean();
        const err = await page.evaluate(async (id) => {
          const { G } = window.VELSCOUR, p = G.player, w = G.world;
          const { FX } = await import('/src/gfx/spellfx.js');
          w.rebuildGrid();
          try { FX[id].demo(w, p, w.creatures.filter((c) => c.team === 'enemy' && !c.dead)); } catch (e) { return e.message + ' ' + (e.stack || '').split('\n')[1]; }
          return null;
        }, f.id);
        if (err) { fail(`${f.id}: ${err}`); continue; }
        const fp = await page.evaluate(async () => { const { G } = window.VELSCOUR; const { camera } = await import('/src/core/view.js'); const f = G.world.creatures.find((c) => c.team === 'enemy' && !c.dead) || G.player; return camera.tileToScreen(f.x, f.y, 20); });
        await page.mouse.move(fp[0], fp[1]);
        const files = [];
        let at = 0;
        for (const s of f.at) {
          await step(s - at); at = s;
          if (!NOSHOTS) { const file = `${f.id}_${files.length}.png`; await page.screenshot({ path: path.join(DIR, file), clip: await clip(f.focus) }); files.push(file); }
        }
        shots.push({ ...f, files });
        const dbg = process.env.FXDEBUG ? await page.evaluate(async () => { const { particles, effects } = await import('/src/gfx/vfx.js'); const c = {}; for (const q of particles) if (q.life > 0) c[q.type] = (c[q.type] || 0) + 1; return JSON.stringify({ c, e: effects.length, foes: window.VELSCOUR.G.world.creatures.filter((m) => m.team === 'enemy' && !m.dead).map((m) => (m.affixes || []).join('+')) }); }) : '';
        console.log(`${f.id.padEnd(22)} ${f.name} ${dbg}`);
      }
    }
  }
  // the review page
  if (shots.length) {
    const prev = fs.existsSync(path.join(DIR, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')) : [];
    const all = [...prev.filter((s) => !shots.find((n) => n.id === s.id)), ...shots];
    fs.writeFileSync(path.join(DIR, 'index.json'), JSON.stringify(all, null, 1));
    const html = ['<!doctype html><meta charset="utf-8"><title>Spell FX</title><style>body{background:#111;color:#ddd;font:14px sans-serif}img{width:380px;margin:2px}h3{margin:18px 0 4px}</style>'];
    for (const s of all) html.push(`<h3>${s.id} — ${s.name} <small>[${s.cat}] ${s.desc}</small></h3>` + s.files.map((f) => `<img src="${f}">`).join(''));
    fs.writeFileSync(path.join(DIR, 'index.html'), html.join('\n'));
  }
  if (bad) process.exitCode = 1;
  report(errors);
  await browser.close();
})();
