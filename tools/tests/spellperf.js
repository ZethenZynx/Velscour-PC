// What each skill costs to draw: a pack round the hero, one skill cast over and over (3 a second), the frame cap off on
// the real GPU. Per skill: mean / 99th / worst frame (ms), update and render CPU ms, particles and effects alive.
//   node tools/tests/spellperf.js [classes|all] [secs=2] [skill name filter]
//   PROFILE=1: the functions that cost the most over each class's run; MOBILE=1 THROTTLE=4: the phone proxy
//   GAP=0.3: seconds between casts; TOP=n rows; JSON=file: also write the rows (for before/after)
//   INIT=js (before the game) / EVAL=js (once loaded): to switch things off and see what costs
//   PROBE=file.js: a script run before the game; its window.__probe(frames) ({ cnt, slow, by }) is printed per skill
//   FREEZE=1: also the cost of redrawing the last moment, GPU included (steady where the frame times are noisy)
//     (a PROBE script's window.__attrib(time) can switch things off in that frozen moment and list what each cost)
//   MIX=1: one row per class, every attack skill cast in turn (a real fight's pile-up)
const fs = require('fs');
process.env.CHROMIUM_ARGS = process.env.CHROMIUM_ARGS || (process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=vulkan') + ' --enable-gpu --ignore-gpu-blocklist --disable-gpu-vsync --disable-frame-rate-limit';
const { openGame } = require('./harness');
const SEED = `(() => { let s = 1; Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`;
const KEY = process.env.FREEZE ? 'frozen' : 'fr';
const SECS = +(process.argv[3] || 2), FILTER = process.argv[4], MOBILE = process.env.MOBILE === '1', GAP = +(process.env.GAP || 0.3);
(async () => {
  const { browser, ctx, page, errors } = await openGame(MOBILE ? { width: 844, height: 390, mobile: true } : { width: 1920, height: 1080, init: SEED + (process.env.PROBE ? fs.readFileSync(process.env.PROBE, 'utf8') : process.env.INIT || '') });
  const cdp = await ctx.newCDPSession(page);
  if (process.env.PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); }
  if (process.env.EVAL) await page.evaluate(process.env.EVAL);
  if (process.env.THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE });
  const all = await page.evaluate(async () => Object.keys((await import('/src/data/skills.js')).CLASS_SKILLS));
  const classes = !process.argv[2] || process.argv[2] === 'all' ? all : process.argv[2].split(',');
  const rows = [];
  for (const cls of classes) {
    const skills = await page.evaluate(async ([cls]) => {
      const { G, game } = window.VELSCOUR;
      await game.newChar(cls, 'Perf');
      document.querySelectorAll('.screen').forEach((s) => s.remove()); G.ui.modalCount = 0;
      const { BIOME_BY_ID } = await import('/src/data/biomes.js'), { CLASS_SKILLS } = await import('/src/data/skills.js');
      G.godMode = true;
      let spot = null, best = 0;
      for (let tries = 0; tries < 10 && best < 9; tries++) {
        game.buildDungeon(6, BIOME_BY_ID.catacombs); spot = null; best = 0;
        const m = G.world.map, dp = new Int16Array(m.w * m.h);
        for (let y = 1; y < m.h; y++) for (let x = 1; x < m.w; x++) {
          if (!m.walkable(x + 0.5, y + 0.5)) continue;
          const v = 1 + Math.min(dp[(y - 1) * m.w + x], dp[y * m.w + x - 1], dp[(y - 1) * m.w + x - 1]); dp[y * m.w + x] = v;
          if (v > best || !spot) { best = v; spot = [x - v / 2 + 1, y - v / 2 + 1]; }
        }
      }
      await new Promise((r) => setTimeout(r, 400));
      for (const sk of CLASS_SKILLS[cls]) G.char.skills[sk.id] = 10;
      G.char.level = 60; G.player.recompute(); window.__spot = spot;
      if (!window.__wrapped) {
        window.__wrapped = true;
        const T = window.__T = { u: 0, r: 0, n: 0 };
        for (const [k, f] of [['update', 'u'], ['render', 'r']]) { const o = game[k].bind(game); game[k] = (...a) => { const t = performance.now(), v = o(...a); T[f] += performance.now() - t; if (f === 'r') T.n++; return v; }; }
      }
      return CLASS_SKILLS[cls].filter((s) => s.kind && s.kind !== 'passive').map((s) => [s.id, s.name, s.kind]);
    }, [cls]);
    if (process.env.PROFILE) await cdp.send('Profiler.start');
    const list0 = process.env.MIX ? [['', '(idle)', ''], ['*', '(mix)', '']] : [['', '(idle)', ''], ...skills];
    for (const [id, name, kind] of list0) {
      if (FILTER && id && !FILTER.toLowerCase().split(',').some((q) => name.toLowerCase().includes(q))) continue;
      const r = await page.evaluate(async ([cls, id, secs, gap, freeze]) => {
        const { G } = window.VELSCOUR, p = G.player, w = G.world, T = window.__T;
        const { makeMonster } = await import('/src/game/monster.js'), { CLASS_SKILLS } = await import('/src/data/skills.js');
        const { effects, texts, particles, decals } = await import('/src/gfx/vfx.js');
        w.creatures = w.creatures.filter((c) => c === p);
        w.hazards.length = effects.length = texts.length = particles.length = decals.length = w.loot.length = 0;
        p.channel = null; [p.x, p.y] = window.__spot;
        const ros = w.biome.roster || ['skeleton'];
        for (let i = 0; i < 12; i++) {
          const a = i * 0.5236, d = 1.6 + (i % 3) * 1.2, m = makeMonster(w, ros[i % ros.length], w.biome, 6, 'normal', p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
          m.maxHp = m.hp = 1e9; m.speed = 0; m.awake = true; m.atkCd = 999; m.cd = 999; w.add(m);
        }
        w.rebuildGrid();
        const sks = id === '*' ? CLASS_SKILLS[cls].filter((s) => s.kind && s.kind !== 'passive') : CLASS_SKILLS[cls].filter((s) => s.id === id), foes = w.creatures.filter((c) => c.team === 'enemy');
        await new Promise((r) => setTimeout(r, 150));
        T.u = T.r = T.n = 0;
        if (window.__probeReset) window.__probeReset();
        const dts = [], t0 = performance.now();
        let last = 0, next = 0, casts = 0, P = 0, E = 0, H = 0, i = 0;
        await new Promise((done) => {
          const f = (t) => {
            if (last) dts.push(t - last);
            last = t;
            const el = (t - t0) / 1000;
            P = Math.max(P, particles.length); E = Math.max(E, effects.length); H = Math.max(H, w.hazards.length);
            if (sks.length && el >= next) {
              const sk = sks[i % sks.length];
              next = el + gap; p.castLock = 0; p.cooldowns = {}; p.mana = 99999; p.rage = 100; p.hp = p.maxHp;
              if (id === '*') [p.x, p.y] = window.__spot;
              const tg = foes[(i++ * 5) % foes.length];
              p.aim = [tg.x, tg.y];
              if (sk.kind === 'corpse') w.corpses.push({ x: tg.x, y: tg.y, sprite: 'zombie', pal: {}, px: 2.3, scale: 1, t: 0, maxHp: 50, arch: 'zombie', level: 8 });
              try { if (p.tryUseSkill(sk, tg.x, tg.y, tg)) casts++; } catch (e) { console.error(e); }
            }
            if (el < secs) requestAnimationFrame(f); else done();
          };
          requestAnimationFrame(f);
        });
        let frozen = 0, parts = null;
        if (freeze) { // the same moment drawn over and over, to the last pixel (a 1 px read waits for the GPU): the true cost of a frame, free of queues
          const { game } = window.VELSCOUR, up = game.update, rd = game.render, cv = G.canvas, t1 = document.createElement('canvas');
          t1.width = t1.height = 1;
          const g1 = t1.getContext('2d', { willReadFrequently: true }), sync = () => { g1.drawImage(cv, 0, 0, 1, 1, 0, 0, 1, 1); g1.getImageData(0, 0, 1, 1); };
          game.update = () => {}; game.render = () => {};
          rd.call(game); sync();
          const ts = [];
          for (let k = 0; k < 5; k++) { const t = performance.now(); for (let j = 0; j < 8; j++) rd.call(game); sync(); ts.push((performance.now() - t) / 8); }
          frozen = Math.min(...ts);
          if (window.__attrib && frozen > 7) parts = await window.__attrib(() => { const t = performance.now(); for (let j = 0; j < 8; j++) rd.call(game); sync(); return (performance.now() - t) / 8; });
          game.update = up; game.render = rd;
        }
        dts.sort((a, b) => a - b);
        const n = dts.length;
        return { frozen, parts, fr: dts.reduce((a, b) => a + b, 0) / n, p99: dts[Math.min(n - 1, n * 0.99 | 0)], max: dts[n - 1], u: T.u / T.n, r: T.r / T.n, casts, P, E, H, probe: window.__probe && window.__probe(n) };
      }, [cls, id, SECS, GAP, !!process.env.FREEZE]);
      if (r.parts) console.log('== ' + [name, ...r.parts].join(String.fromCharCode(10) + '  '));
      if (r.probe) console.log(['== ' + name + ' frame ' + r.fr.toFixed(1), r.probe.cnt, ...r.probe.slow, '-- calls a frame', ...r.probe.by].join(String.fromCharCode(10) + '  '));
      rows.push({ cls, name, kind, ...r });
    }
    if (process.env.PROFILE) {
      const { profile } = await cdp.send('Profiler.stop'), self = new Map(), by = new Map(profile.nodes.map((n) => [n.id, n]));
      profile.samples.forEach((s, i) => { const n = by.get(s).callFrame, k = n.functionName + ' ' + n.url.split('/').pop() + ':' + (n.lineNumber + 1); self.set(k, (self.get(k) || 0) + profile.timeDeltas[i]); });
      [...self].sort((a, b) => b[1] - a[1]).slice(0, 24).forEach(([k, v]) => console.log(`  ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`));
    }
    const f = (v) => v.toFixed(2).padStart(7), top = rows.filter((r) => r.cls === cls), idle = top[0], rest = top.slice(1);
    console.log(`${cls}  (mean of ${rest.length}: ${f(rest.reduce((s, r) => s + r.fr, 0) / rest.length)})`);
    for (const r of [idle, ...rest.sort((a, b) => b[KEY] - a[KEY]).slice(0, +(process.env.TOP || 8))]) console.log(`  ${r.name.padEnd(26)} ${r.kind.padEnd(10)} ${process.env.FREEZE ? 'frozen ' + f(r.frozen) + ' ' : ''}frame ${f(r.fr)} p99 ${f(r.p99)} max ${f(r.max)} upd ${f(r.u)} rnd ${f(r.r)} casts ${r.casts} P ${r.P} E ${r.E} H ${r.H}`);
  }
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(rows));
  if (errors.length) console.log(errors.slice(0, 5).join('\n'));
  await browser.close();
})();
