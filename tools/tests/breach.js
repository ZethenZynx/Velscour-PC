// THE ETERNAL BREACH (docs/ETERNAL_BREACH.md), in the browser:
//   town        neither town exposes the standalone Breach portal
//   progression the four scheduled campaign Breaches are per-character and leave Infinite Endgame alone
//   play        a bot plays every shrine scenario (and the Heart) on a live floor: each must be won, no long idle waits,
//          never more than 3 s with nothing of the fight alive and nothing else to do (the next wave comes at once),
//          every foe lands on the walkable ground, and every nest, Heart Shard and marker can be walked up to
//   arrive every arrival kind brought in on a live floor, mid-flight screenshots
//   shots  a floor's overview, an island, a ruin, a ward, a fight
//   rules  the final boss's reward table, a death in the Breach (no Defiance, the descent untouched), save migration,
//          the lights a frame stay well under the cap
//   perf   frame cost on a floor (update / render ms over 10 s of a fight), beside the Mountainside's
//   node tools/tests/breach.js [town,progression,play,arrive,shots,rules,perf] [floor]      (all by default; floor 2)
const { openGame, report } = require('./harness');
const PARTS = (process.argv[2] || 'town,progression,play,arrive,shots,rules,perf').split(',');
const FLOOR = +(process.argv[3] || 2);

(async () => {
  const { browser, page, errors, shot } = await openGame({ width: 1366, height: 860 });
  const enter = async (floor, types = null) => {
    await page.evaluate(([floor, types]) => { const { G, game } = window.VELSCOUR; G.breachTypes = types; G.char.breach.best = Math.max(G.char.breach.best, floor - 1); game.enterBreach(floor); }, [floor, types]);
    await page.waitForFunction((f) => window.VELSCOUR.G.world?.breach?.floor === f && document.querySelector('#loading').classList.contains('hidden'), floor, { timeout: 60000 });
  };
  try {
    if (process.env.BREACH_CLASS) await page.evaluate((c) => { window.BREACH_CLASS = c; }, process.env.BREACH_CLASS); // e.g. lancer
    await page.evaluate(async () => { await window.VELSCOUR.game.newChar(window.BREACH_CLASS || 'paladin', 'Breacher'); });
    await page.waitForTimeout(300);

    // ------------------------------------------------ town: Breach entry comes from campaign milestones
    if (PARTS.includes('town')) {
      const r = await page.evaluate(async () => {
        const { G, game } = window.VELSCOUR, bad = [];
        if (G.world.portals.some((p) => p.breach)) bad.push('Herrington Hollow still exposes a purple portal');
        await game.enterAct2Town();
        if (G.world.portals.some((p) => p.breach)) bad.push('Sunscorch Oasis still exposes a purple portal');
        game.enterTown();
        return { bad };
      });
      console.log('town portals', JSON.stringify(r));
      for (const b of r.bad) errors.push('[town] ' + b);
    }

    // ------------------------------------------------ campaign schedule and per-character completion
    if (PARTS.includes('progression')) {
      const r = await page.evaluate(async () => {
        const { G, game } = window.VELSCOUR;
        const { CAMPAIGN_BREACH_SCHEDULE, resolveDepthDestination } = await import('/src/data/breach.js');
        const c = G.char, originalEnter = game.enterBreach;
        const original = structuredClone(c.breach);
        const results = CAMPAIGN_BREACH_SCHEDULE.map((entry) => {
          c.breach.campaignCleared = {};
          const pending = resolveDepthDestination(entry.depth, c, 'catacombs');
          c.breach.campaignCleared[entry.act] = true;
          const complete = resolveDepthDestination(entry.depth, c, entry.host);
          return { depth: entry.depth, floor: pending.floor, act: pending.campaignAct, complete: complete.id };
        });
        const endgame = [101, 110, 500].map((depth) => resolveDepthDestination(depth, c, 'frozen').id);
        game.enterBreach = originalEnter;
        c.breach = original;
        game.autosave();
        return { results, endgame };
      });
      console.log('campaign breach progression', JSON.stringify(r));
      if (r.results.map((x) => `${x.depth}:${x.floor}:${x.act}`).join(',') !== '13:1:1,38:6:2,63:11:3,88:16:4') errors.push('[progression] scheduled campaign routing/objective tiers are incorrect');
      if (r.results.map((x) => x.complete).join(',') !== 'overworld,serpentine_tower,mountainside,pirate_seas') errors.push('[progression] completed encounter did not return to the original depth environment');
      if (r.endgame.join(',') !== 'frozen,frozen,frozen') errors.push('[progression] Infinite Endgame is still automatically entering Eternal Breach');
    }

    // ------------------------------------------------ a bot plays every scenario
    if (PARTS.includes('play')) {
      const types = await page.evaluate(async () => Object.keys((await import('/src/game/breach.js')).SCENARIOS).filter((t) => t !== 'heart'));
      for (let k = 0; k < types.length; k += 7) {
        const batch = types.slice(k, k + 7);
        while (batch.length < 7) batch.push('surge');
        await enter(FLOOR, batch.slice());
        const r = await page.evaluate(async () => {
          const { G } = window.VELSCOUR;
          const { hit } = await import('/src/game/combat.js');
          const W = G.world, P = G.player, run = W.overworldScenario, out = [], bad = [], dt = 1 / 15;
          G.godMode = true;
          for (const m of W.creatures) if (m.team === 'enemy') m.dead = true;
          const step = (S, st) => {
            const foes = S.foes.filter((m) => !m.dead && m.targetable !== false);
            // the Heart's keeper takes a fifth of its life a hit, so both of its shield phases (the Heart Shards) come
            for (const m of W.creatures) if (!m.dead && m.team === 'enemy' && m.targetable !== false && Math.hypot(m.x - P.x, m.y - P.y) < 2.4) hit(P, m, S.type === 'heart' && m.breachBoss ? m.maxHp * 0.2 : 1e12, 'phys', { crit: false });
            let goal = null, use = null;
            const near = foes.filter((m) => Math.hypot(m.x - P.x, m.y - P.y) < 6);
            const o = run.objective;
            if (o && !near.length) { goal = [o.x, o.y]; if (Math.hypot(o.x - P.x, o.y - P.y) < (o.reach || 1.4)) use = o; }
            if (!goal && foes.length) { const m = foes.reduce((a, b) => Math.hypot(a.x - P.x, a.y - P.y) < Math.hypot(b.x - P.x, b.y - P.y) ? a : b); goal = [m.x, m.y]; }
            if (use && use.use) use.use();
            if (near.length || use) { st.maxIdle = Math.max(st.maxIdle, st.idle); st.idle = 0; } else st.idle += dt;
            if (goal && Math.hypot(goal[0] - P.x, goal[1] - P.y) > 0.6) {
              if ((st.repath -= dt) <= 0 || !st.path?.length) { st.path = W.map.findPath(P.x, P.y, goal[0], goal[1], 60000, 0.28) || []; st.repath = 0.4; }
              while (st.path.length && Math.hypot(st.path[0][0] - P.x, st.path[0][1] - P.y) < 0.3) st.path.shift();
              if (st.path.length) { const [tx, ty] = st.path[0], d = Math.hypot(tx - P.x, ty - P.y), kk = Math.min(1, dt * 4.5 / d); W.map.move(P, (tx - P.x) * kk, (ty - P.y) * kk); }
            }
          };
          for (const S of run.scenarios) {
            if (S.wyrm) continue;   // (the wyrm's fight has its own test, breach_dragon.js; it is slain before the Heart)
            if (S === run.heart) {
              for (const o of run.scenarios) if (o !== S && !o.completed && !o.wyrm) o.finish();
              if (run.wyrm && !run.wyrm.slain) { run.wyrm.force.fight(); run.wyrm.m.dead = true; run.update(dt); }
              if (run.wyrm && !run.wyrm.slain) bad.push('the wyrm could not be slain before the Heart');
            }
            run.force(S);
            const st = { idle: 0, maxIdle: 0, repath: 0, path: null }; let t = 0;
            // where they land: on the walkable ground, and a nest or Heart Shard (they never move) where the hero can walk up
            const off = new Set(), stuck = new Set(), seen = new Set();
            // where the hero can walk in this fight: the walkways are locked to him, so the island's own tiles only
            const M = W.map, own = M.breach.own, N = M.w;
            const isleReach = () => { const s0 = M.tileIdx(P.x, P.y), got = new Set([s0]), q = [s0];
              for (let k = 0; k < q.length; k++) { const i = q[k], x = i % N, y = (i / N) | 0;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * N + x + dx; if (!got.has(j) && own[j] === S.o.idx && M.walkableTile(x + dx, y + dy) && M.stepOk(i, j)) { got.add(j); q.push(j); } } }
              return got; };
            const canReach = (x, y, r) => { for (const i of isleReach()) if (Math.hypot((i % N) + 0.5 - x, ((i / N) | 0) + 0.5 - y) <= r) return true; return false; };
            const landed = () => {
              // the fight's markers (a resonator, a grapple, a coffin, a door, a keystone) can be walked up to
              for (const mk of S.markers) {
                if (seen.has(mk)) continue;
                seen.add(mk);
                if (!canReach(mk.x, mk.y, (mk.reach || 1.4) - 0.3)) stuck.add(mk.label);
              }
              for (const m of S.foes) {
              if (m.dead || m.entering || m.targetable === false || seen.has(m)) continue;
              seen.add(m);
              if (!W.map.walkable(m.x, m.y)) off.add(m.name);
              if (m.static && !canReach(m.x, m.y, 1.8)) stuck.add(m.name);
            } };
            // the longest stretch with nothing of the fight alive and no task to do: the hero waiting for monsters
            let empty = 0, emptyMax = 0;
            while (t < 400 && !S.completed) {
              t += dt; G.time += dt; G.frame++; W.update(dt); run.update(dt); landed(); step(S, st); if (G.player.dead) break;
              // (a boss, and the Heart's shards, are always something to fight)
              const none = !S.foes.some((m) => !m.dead && (S.type === 'heart' || m.breachBoss || !m.static)), task = S.objective && (S.objective.use || S.type === 'anchor' || S.type === 'hold');
              if (none && !task && !S.completed) empty += dt; else { emptyMax = Math.max(emptyMax, empty); empty = 0; }
            }
            st.emptyMax = Math.max(emptyMax, empty);
            st.maxIdle = Math.max(st.maxIdle, st.idle);
            const left = S.foes.filter((m) => !m.dead).length;
            // a fight that never ends: what is left of it, and why the hero can't finish it
            if (!S.completed && S.objective) {
              const o = S.objective, path = W.map.findPath(P.x, P.y, o.x, o.y, 60000, 0.28), end = path && path[path.length - 1];
              out.push(`   objective at ${o.x.toFixed(1)},${o.y.toFixed(1)} reach ${o.reach} lv ${W.map.hgt[W.map.tileIdx(o.x, o.y)]} walkable ${W.map.walkable(o.x, o.y)}; hero at ${P.x.toFixed(1)},${P.y.toFixed(1)} lv ${W.map.hgt[W.map.tileIdx(P.x, P.y)]} ${Math.hypot(o.x - P.x, o.y - P.y).toFixed(2)} away; path ends ${end ? Math.hypot(end[0] - o.x, end[1] - o.y).toFixed(2) : 'none'} from it`);
            }
            if (!S.completed) for (const m of S.foes.filter((q) => !q.dead).slice(0, 6)) {
              const own = W.map.breach.own[W.map.tileIdx(m.x, m.y)];
              out.push(`   left: ${m.name} at ${m.x.toFixed(1)},${m.y.toFixed(1)} island ${own} (fight's ${S.o.idx}) walkable ${W.map.walkable(m.x, m.y)} flow ${W.map.flowAt(m.x, m.y)} entering ${!!m.entering} targetable ${m.targetable} static ${!!m.static} alpha ${m.alpha} z ${(m.z || 0).toFixed(0)} hero ${Math.hypot(m.x - P.x, m.y - P.y).toFixed(1)} away`);
            }
            const line = `${S.type} — ${S.title} (${S.o.kind}): ${S.completed ? 'won' : 'STUCK (' + (S.progress() || '') + `, ${left} foes)`} in ${t.toFixed(0)}s, foes ${S.foes.length}, longest wait ${st.maxIdle.toFixed(1)}s, longest with no monster ${st.emptyMax.toFixed(1)}s`;
            out.push(line);
            if (!S.completed || st.maxIdle > 25 || st.emptyMax > 3) bad.push(line);
            if (off.size) bad.push(`${S.type}: ${off.size} landed off the ground (${[...off].slice(0, 3).join(', ')})`);
            if (stuck.size) bad.push(`${S.type}: the hero can't walk up to ${[...stuck].join(', ')}`);
            // a won shrine drops its wards and leaves a reliquary
            if (S.completed && S !== run.heart && !W.chests.some((c) => Math.hypot(c.x - S.C[0], c.y - S.C[1]) < 3)) bad.push(S.type + ': no reliquary');
            if (S.completed && run.wards.some((w) => w.closed && w.b.ward === S.o.idx)) bad.push(S.type + ': its wards still stand');
            if (S.completed && S.locks.some((l) => l.closed)) bad.push(S.type + ': its locks still stand');
          }
          if (!run.completed) bad.push('the floor was never won');
          if (!W.portals.some((q) => q.type === 'exit' && q.active)) bad.push('no exit after the Heart');
          if (!W.loot.some((l) => l.kind === 'item')) bad.push('the Heart dropped no item');
          // the exit can be walked up to and used (a brazier once stood on it)
          const ex = W.portals.find((q) => q.type === 'exit');
          if (ex) {
            const path = W.map.findPath(P.x, P.y, ex.x, ex.y, 60000, 0.28), end = path && path[path.length - 1];
            if (!W.map.walkable(ex.x, ex.y) || !end || Math.hypot(end[0] - ex.x, end[1] - ex.y) > ex.reach - 0.3) bad.push('the exit portal cannot be walked up to');
            const { activeExitSpriteAt } = await import('/src/core/interactable-hit.js');
            const { camera } = await import('/src/core/view.js');
            const [sx, sy] = camera.tileToScreen(ex.x, ex.y);
            const selected = activeExitSpriteAt(W.portals, sx, sy, camera.zoom, (x, y, z) => camera.tileToScreen(x, y, z));
            if (selected !== ex || typeof selected?.use !== 'function') bad.push('the completed exit cannot be selected through the visible portal hitbox');
          }
          return { out, bad };
        });
        console.log(r.out.join('\n'));
        for (const b of r.bad) errors.push('[play] ' + b);
      }
    }

    // ------------------------------------------------ every arrival
    if (PARTS.includes('arrive')) {
      await enter(FLOOR);
      await page.waitForTimeout(3500); // the floor's banner
      const kinds = await page.evaluate(async () => (await import('/src/game/breach.js')).ARRIVALS);
      for (const kind of kinds) {
        const r = await page.evaluate(async (kind) => {
          const { G, game } = window.VELSCOUR;
          const { arrive } = await import('/src/game/breach.js');
          const W = G.world, P = G.player, run = W.overworldScenario;
          G.godMode = true;
          for (const m of W.creatures) if (m.team === 'enemy') m.dead = true;
          const o = run.islands.filter((q) => q.kind !== 'small')[0];
          P.x = o.cx + 1; P.y = o.cy + 2.5;
          const ms = arrive(W, o, kind, 4, { near: P });
          let t = 0, mid = false;
          const midT = { ride: 1.1, shard: 1.4, chain: 0.7, sky: 0.6, climb: 0.6, coffin: 0.7, doorway: 0.7, meteor: 0.6 }[kind] || 0.4;
          while (t < midT) { t += 1 / 30; G.time += 1 / 30; G.frame++; game.update(1 / 30); }
          game.render();
          mid = ms.some((m) => !m.targetable);
          return { n: ms.length, mid };
        }, kind);
        await shot('breach_arrive_' + kind);
        const fin = await page.evaluate(async () => {
          const { G, game } = window.VELSCOUR;
          let t = 0;
          while (t < 8) { t += 1 / 30; G.time += 1 / 30; G.frame++; game.update(1 / 30); }
          const ms = G.world.creatures.filter((m) => m.team === 'enemy' && !m.dead);
          const stuck = ms.filter((m) => m.entering || m.targetable === false).length;
          const off = ms.filter((m) => !G.world.map.isFloor(m.x, m.y)).length;
          for (const m of ms) m.dead = true;
          return { live: ms.length, stuck, off };
        });
        console.log(`arrive ${kind}: ${r.n} brought, in flight at the shot: ${r.mid}; after 8 s ${fin.live} alive, ${fin.stuck} still arriving, ${fin.off} off the ground`);
        if (r.n < 2 || fin.stuck || fin.off) errors.push(`[arrive] ${kind}: brought ${r.n}, stuck ${fin.stuck}, off ${fin.off}`);
      }
    }

    // ------------------------------------------------ screenshots
    if (PARTS.includes('shots')) {
      await enter(FLOOR);
      await page.waitForTimeout(3500);
      const at = async (name, fn, zoom = 1) => {
        await page.evaluate(async ([src, zoom]) => {
          const { G } = window.VELSCOUR, W = G.world, run = W.overworldScenario, P = G.player;
          const { camera } = await import('/src/core/view.js');
          const p = new Function('W', 'run', 'P', src)(W, run, P);
          if (p) { P.x = p[0]; P.y = p[1]; }
          G.settings.zoom = zoom; camera.computeZoom(); camera.follow(P.x, P.y, 0, true);
        }, [fn, zoom]);
        await page.waitForTimeout(900);
        await shot('breach_' + name);
      };
      // (the wards stand open for the photos: a closed one puts the hero back on the start island)
      await at('overview', 'for (const m of W.creatures) if (m.team === "enemy") m.dead = true; for (const w of run.wards) { w.was = w.closed; w.closed = false; } return [W.map.w / 2, W.map.h / 2];', 0.3);
      await at('start', 'const o = run.islands.find((q) => q.start); return [o.cx, o.cy + 1.5];', 1);
      await at('heart', 'const o = run.islands[run.heart.o.idx]; return [o.cx, o.cy + 3];', 0.7);
      await at('ruin', 'const S = run.scenarios.find((s) => s.o.ruin) || run.scenarios[0]; return [S.C[0], S.C[1] + 1.5];', 0.85);
      // the hero on the ward's near side, the other wards open (one still closed nearer the start, or the hero beyond
      // this one, puts him back where he last stood)
      await at('ward', 'for (const w of run.wards) w.closed = w === run.wards[0] && w.was; const w = run.wards[0], b = W.breachBridges[w.b.idx], N = W.map.w; const i = (b.nearTiles || []).filter((t) => W.map.walkableTile(t % N, (t / N) | 0)).sort((a, c) => Math.hypot(a % N - w.x, ((a / N) | 0) - w.y) - Math.hypot(c % N - w.x, ((c / N) | 0) - w.y))[2]; return i === undefined ? [w.x - 1.5, w.y + 1.5] : [(i % N) + 0.5, ((i / N) | 0) + 0.5];', 1);
      await at('fight', 'for (const w of run.wards) w.closed = w.was; const S = run.scenarios.find((s) => s.type !== "heart"); run.force(S); for (let i = 0; i < 90; i++) { W.update(1/30); run.update(1/30); } return null;', 1);
      await page.evaluate(async () => { const { G } = window.VELSCOUR; const { camera } = await import('/src/core/view.js'); G.settings.zoom = 1; camera.computeZoom(); });
    }

    // ------------------------------------------------ rules
    if (PARTS.includes('rules')) {
      // the lights a frame (48 at most, vfx.js): a floor's lamps and shrines across the map must not fill them, or the
      // ones on screen (spells, the fight at hand) are dropped
      await enter(FLOOR);
      const lit = await page.evaluate(async () => {
        const { G, game } = window.VELSCOUR, { lights } = await import('/src/gfx/vfx.js'), run = G.world.overworldScenario;
        let most = 0;
        for (let i = 0; i < 40; i++) { G.time += 1 / 30; game.update(1 / 30); most = Math.max(most, lights.length); }
        run.force(run.scenarios.find((q) => q !== run.heart));
        for (let i = 0; i < 60; i++) { G.time += 1 / 30; game.update(1 / 30); most = Math.max(most, lights.length); }
        run.current.finish();
        return most;
      });
      console.log(`lights a frame: at most ${lit} of 48`);
      if (lit >= 40) errors.push(`[rules] ${lit} lights a frame: the floor's far lamps crowd out the ones on screen`);
      const r = await page.evaluate(async () => {
        const { G, game } = window.VELSCOUR;
        const { breachReward, BREACH_ODDS, breachDepth } = await import('/src/data/breach.js');
        const { migrate } = await import('/src/game/save.js');
        const bad = [], N = 20000, tally = (floor, first) => { const n = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < N; i++) n[breachReward(floor, first)]++; return n.map((v) => v / N); };
        const f1 = tally(2, true), f2 = tally(2, false);
        if (f1[2] !== 1 || f2[2] !== 1) bad.push('floors 1-3 must always give a Rare');
        const f5a = tally(6, true), f5b = tally(6, false);
        if (f5a[3] !== 1) bad.push('floors 4-10 first clear must be an Epic');
        if (f5b[2] < 0.95 || f5b[4] < 0.005 || f5b[4] > 0.05 || f5b[3] || f5b[5]) bad.push('floors 4-10 repeats: ' + f5b.join(','));
        const f12a = tally(12, true), f12b = tally(12, false);
        if (f12a[2] || f12a[3] < 0.8 || f12a[4] < 0.05 || f12a[5] < 0.01 || f12a[5] > f12a[4]) bad.push('floor 11+ first clear: ' + f12a.join(','));
        if (f12b[2] < 0.9 || !(f12b[3] + f12b[4] + f12b[5] > 0)) bad.push('floor 11+ repeats: ' + f12b.join(','));
        if (breachDepth(1) !== 10 || breachDepth(7) !== 70) bad.push('floor n is depth 10n');
        // a death in the Breach: no Defiance, the descent stays
        game.enterTown();
        const c = G.char, d0 = c.depth, def0 = c.defiance ? c.defiance.n : 0;
        G.godMode = false;
        return { bad, f5b, f12a, f12b, d0, def0, migrated: JSON.stringify(migrate({ classId: 'paladin', bag: [], equip: {}, skills: {}, bar: [] }).breach), odds: BREACH_ODDS };
      });
      console.log('rewards', JSON.stringify(r));
      for (const b of r.bad) errors.push('[rules] ' + b);
      // a monster up on a ledge the hero can't climb is torn back down next to him
      await enter(1);
      const ledge = await page.evaluate(async () => {
        const { G } = window.VELSCOUR;
        const { arrive } = await import('/src/game/breach.js');
        const W = G.world, P = G.player, map = W.map, run = W.overworldScenario, own = map.breach.own, here = own[map.tileIdx(P.x, P.y)];
        G.godMode = true;
        for (const m of W.creatures) if (m.team === 'enemy') m.dead = true;
        const [m] = arrive(W, run.islands[here], 'rise', 1, { near: P });
        if (!m) return 'no monster arrived';
        for (let k = 0; k < 40; k++) { G.time += 0.05; W.update(0.05); }
        let t = -1;
        for (let r = 3; r < 6 && t < 0; r++) for (let a = 0; a < 16 && t < 0; a++) {
          const x = Math.floor(P.x + Math.cos(a * 0.39) * r), y = Math.floor(P.y + Math.sin(a * 0.39) * r), i = map.tileIdx(x, y);
          if (own[i] === here && map.walkableTile(x, y)) t = i;
        }
        if (t < 0) return 'no ledge tile';
        map.hgt[t] += 8; map.flowFrom = [-999, -999]; map._hrAt = -2; // 8 levels up: a monster drops off it, the hero can't climb it
        m.x = (t % map.w) + 0.5; m.y = ((t / map.w) | 0) + 0.5; m.speed = 0;
        let s = 0;
        while (s < 8 && map.tileIdx(m.x, m.y) === t) { s += 0.05; G.time += 0.05; W.update(0.05); run.update(0.05); }
        map.hgt[t] -= 8; map.flowFrom = [-999, -999]; map._hrAt = -2;
        return map.tileIdx(m.x, m.y) === t ? 'still up there after 8 s' : 'pulled down in ' + s.toFixed(1) + ' s';
      });
      console.log('ledge', ledge);
      if (!ledge.startsWith('pulled')) errors.push('[rules] stranded monster: ' + ledge);
      await enter(1);
      await page.evaluate(() => { const { G } = window.VELSCOUR; G.godMode = false; G.player.hp = 0; G.player.die(null); });
      await page.waitForTimeout(2200);
      await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Return to Town'))?.click());
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => { const { G } = window.VELSCOUR; return { kind: G.world.kind, depth: G.char.depth, def: G.char.defiance ? G.char.defiance.n : 0, text: document.body.innerText.includes('Eternal Breach') }; });
      console.log('death', JSON.stringify(after));
      if (after.kind !== 'town' || after.depth !== r.d0 || after.def !== r.def0) errors.push('[rules] a death in the Breach changed the descent: ' + JSON.stringify(after));
    }
    // ------------------------------------------------ frame cost
    if (PARTS.includes('perf')) {
      // The game's own loop (requestAnimationFrame), 8 s: update/render time for each scene.
      const measure = async () => page.evaluate(() => new Promise((res) => {
        const { G, game } = window.VELSCOUR, u = game.update, rd = game.render, s = { u: 0, r: 0, n: 0 };
        game.update = function (dt) { const t = performance.now(); u.call(this, dt); s.u += performance.now() - t; };
        game.render = function () { const t = performance.now(); rd.call(this); s.r += performance.now() - t; s.n++; };
        setTimeout(() => { game.update = u; game.render = rd; res({ update: +(s.u / s.n).toFixed(2), render: +(s.r / s.n).toFixed(2), creatures: G.world.creatures.length }); }, 8000);
      }));
      await page.evaluate(() => { window.VELSCOUR.G.godMode = true; });
      await enter(FLOOR);
      await page.waitForTimeout(1500);
      const b = await measure();
      await page.evaluate(async () => { const { G, game } = window.VELSCOUR; const { BIOME_BY_ID } = await import('/src/data/biomes.js'); await game.loadLevelArt(BIOME_BY_ID.mountainside); game.buildDungeon(G.char.depth, BIOME_BY_ID.mountainside); });
      await page.waitForTimeout(1500);
      const m = await measure();
      await page.evaluate(() => { window.VELSCOUR.G.godMode = false; });
      console.log(`perf (ms a frame, SwiftShader): breach update ${b.update} render ${b.render} (${b.creatures} creatures); mountainside update ${m.update} render ${m.render} (${m.creatures})`);
    }
  } catch (e) { errors.push('[test] ' + (e.stack || e)); }
  report(errors);
  await browser.close();
})();
