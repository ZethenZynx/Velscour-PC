// Optional high-resolution player art: all 19 classes switch between the pixel and painted
// frames without changing the body/helmet silhouette. This checks assets, frame sizes and masks.
//   node tools/tests/hires.js [classes|all]
const { openGame, report, ALL_CLASSES } = require('./harness');
const arg = process.argv[2] || 'all', CLASSES = arg === 'all' ? ALL_CLASSES : arg.split(',');

(async () => {
  const { browser, page, errors } = await openGame({ width: 1280, height: 800 });
  let failed = false;
  for (const cls of CLASSES) {
    const r = await page.evaluate(async (cls) => {
      const { G, game } = window.VELSCOUR;
      const defaultOff = G.settings.hiResHero === false;
      const { loadSettings, saveSettings } = await import('/src/state.js');
      if (defaultOff) {
        G.settings.hiResHero = true; saveSettings(); G.settings.hiResHero = false; loadSettings();
        if (G.settings.hiResHero !== true) throw new Error('high-resolution setting did not persist');
        G.settings.hiResHero = false; saveSettings();
      }
      await game.loadClassPack(cls);
      const ga = await import('/src/core/gearart.js');
      const meta = ga.gearMeta(cls), src = ga.gearSrc(cls), issues = [];
      const helmPack = src.martialHelms || src.helmetHelms, helms = helmPack?.meta.designs || [];
      const lookGen = cls === 'monk' ? 3 : 2;
      const W = 128, H = 192, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
      const silhouette = (img) => {
        x.clearRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        return Array.from({ length: W * H }, (_, i) => d[i * 4 + 3] > 127);
      };
      const overlap = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { if (a[k] && b[k]) i++; if (a[k] || b[k]) u++; } return u ? i / u : 1; };
      const poolOf = (id) => Math.max(0, meta.armor.designPools.findIndex((ids) => ids.includes(id)));
      const body = (id, finish = 0) => ({ type: 'gear', slot: 'body', equipmentTier: poolOf(id), look: [id, finish, -1, lookGen] });
      const head = (design) => ({ type: 'gear', slot: 'head', equipmentTier: design.designPool, look: [design.id, 0, -1, lookGen] });
      const draw = async (b, h, enabled) => {
        G.settings.hiResHero = enabled;
        if (enabled) await ga.hiResReady(cls, b, h);
        return ga.heroLook(cls, b, h, null, new Map());
      };
      let worst = 1, worstHelmet = 1;
      if (!defaultOff) issues.push('high-resolution player sprites are not disabled by default');
      for (let id = 1; id <= meta.armor.n; id++) {
        const low = silhouette(await draw(body(id), null, false));
        const hd = await draw(body(id), null, true), high = silhouette(hd), ratio = overlap(low, high);
        worst = Math.min(worst, ratio);
        if (ratio < 0.93) issues.push(`armor ${id}: silhouette overlap ${ratio.toFixed(3)}`);
        if (hd.width !== 512 || hd.height !== 768) issues.push(`armor ${id}: frame ${hd.width}x${hd.height}`);
        const recolored = silhouette(await draw(body(id, 1 + (id % 60)), null, true));
        if (overlap(high, recolored) < 0.999) issues.push(`armor ${id}: recolor changed the silhouette`);
        if (id === 1) {
          const test = document.createElement('canvas'); test.width = 512; test.height = 768;
          const c = test.getContext('2d', { willReadFrequently: true }); c.drawImage(hd, 0, 0);
          const data = c.getImageData(0, 0, 512, 768).data; let soft = 0;
          for (let i = 3; i < data.length; i += 4) if (data[i] > 0 && data[i] < 250) soft++;
          if (soft < 200) issues.push('armor 1: painted frame has no antialiased edges');
        }
      }
      if (!['ninja', 'rogue'].includes(cls)) for (const design of helms) {
        const b = body(design.armor || meta.armor.designPools[Math.min(5, design.designPool)]?.[0] || 1);
        const low = silhouette(await draw(b, head(design), false));
        const high = silhouette(await draw(b, head(design), true));
        const ratio = overlap(low, high); worstHelmet = Math.min(worstHelmet, ratio);
        if (ratio < 0.92) issues.push(`helmet ${design.id}: silhouette overlap ${ratio.toFixed(3)}`);
      }
      G.settings.hiResHero = false;
      return { n: meta.armor.n, h: helms.length, worst, worstHelmet, issues };
    }, cls);
    console.log(cls.padEnd(18), r.n, 'armor frames,', r.h, 'helmet designs; minimum silhouette overlap', r.worst.toFixed(3), r.worstHelmet.toFixed(3), r.issues.length ? r.issues.slice(0, 5) : 'ok');
    if (r.issues.length) failed = true;
  }
  report(errors, 20);
  await browser.close();
  if (failed) { console.log('FAIL'); process.exitCode = 1; }
})().catch((error) => { console.error(error); process.exitCode = 1; });
