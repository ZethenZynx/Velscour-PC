// Tooltips on the HUD: hovering (or tapping, on touch) a buff/debuff in the upper-left row says what it is and how long
// it has left; hovering a skill-bar slot (or holding a touch skill button) describes the skill.
// Screenshots: hudtips1_buff, hudtips2_slot (desktop), hudtips3_touch_buff, hudtips4_touch_hold.
const { openGame } = require('./harness');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const setup = async (page, cls = 'paladin') => {
  await page.evaluate(async (cls) => {
    const { G, game } = window.VELSCOUR;
    const { newCharData } = await import('/src/game/save.js');
    const { CLASS_SKILLS } = await import('/src/data/skills.js');
    const c = newCharData(cls, 'Tipper'); c.level = 30;
    const list = CLASS_SKILLS[cls].slice(0, 8);
    for (const s of list) c.skills[s.id] = 3;
    c.bar = Array(15).fill(null); list.forEach((s, i) => { c.bar[i + 1] = s.id; });
    await game.loadClassPack(cls);
    game.startChar(c, false);
    G.godMode = true;
  }, cls);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.VELSCOUR.game.enterDungeon());
  await page.waitForFunction(() => window.VELSCOUR.G.world && window.VELSCOUR.G.world.kind === 'dungeon', null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const { G } = window.VELSCOUR;
    const { SKILLS } = await import('/src/data/skills.js');
    const buffSk = Object.values(SKILLS).find((s) => s.classId === G.char.classId && s.kind === 'buff');
    G.player.addBuff({ id: 'fury', name: 'Elixir of Fury', el: 'fire', stats: { as: 30 }, t: 15, max: 15 });
    G.player.addBuff({ id: 'shrine_x', name: 'Shrine of Might', el: 'fire', stats: { dmg: 25, crit: 10 }, t: 40, max: 40 });
    if (buffSk) G.player.addBuff({ id: buffSk.id, name: buffSk.name, el: buffSk.el, stats: { armor: 20 }, t: 30, max: 30 });
  });
  await page.waitForTimeout(600);
};
const hoverBuff = async (page, i) => {
  const r = await page.evaluate((i) => { const b = document.querySelectorAll('#buff-row .buff')[i]; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i);
  await page.mouse.move(r.x + 40, r.y + 200); await page.mouse.move(r.x, r.y, { steps: 3 });
  return r;
};
const tipText = (page) => page.evaluate(async () => { const { UI } = await import('/src/ui/ui.js'); return UI.tipEl.classList.contains('hidden') ? '' : UI.tipEl.innerText; });

(async () => {
  let { browser, page, errors, shot } = await openGame({ width: 1280, height: 720 });
  await setup(page);
  await page.evaluate(() => document.querySelector('#game-chat')?.classList.add('hidden'));
  const nb = await page.evaluate(() => document.querySelectorAll('#buff-row .buff').length);
  if (nb < 2) fail('buffs shown: ' + nb);
  const texts = [];
  for (let i = 0; i < nb; i++) { await hoverBuff(page, i); await page.waitForTimeout(150); texts.push(await tipText(page)); }
  console.log('buff tips:', texts.map((t) => t.replace(/\s+/g, ' ').slice(0, 90)));
  if (texts.some((t) => !t)) fail('a buff with no tooltip');
  if (!texts.some((t) => /attack speed/.test(t) && /remaining/i.test(t))) fail('Elixir of Fury tip lacks its stat or remaining time');
  await hoverBuff(page, 0); await page.waitForTimeout(200); await shot('hudtips1_buff');
  await page.waitForTimeout(1300);
  if (!(await tipText(page))) fail('buff tip vanished as its timer ticked');
  await page.mouse.move(640, 300); await page.waitForTimeout(150);
  if (await tipText(page)) fail('buff tip stayed after leaving');
  const slot = (await page.$$('#hud-slots .slot'))[1];
  await slot.hover(); await page.waitForTimeout(200);
  const st = await tipText(page);
  console.log('slot tip:', st.replace(/\s+/g, ' ').slice(0, 160));
  if (!/Mana|Rage/.test(st) || st.length < 40) fail('skill slot tip lacks a description');
  await shot('hudtips2_slot');
  if (errors.length) fail('page errors: ' + errors.join(' | '));
  await browser.close();

  ({ browser, page, errors, shot } = await openGame({ width: 844, height: 390, mobile: true }));
  await setup(page);
  await page.evaluate(() => document.querySelector('#game-chat')?.classList.add('hidden'));
  const tb = await page.evaluate(() => { const b = document.querySelector('#buff-row .buff'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!tb) fail('no buff on touch'); else {
    await page.touchscreen.tap(tb.x, tb.y); await page.waitForTimeout(200);
    const tt = await tipText(page); console.log('touch buff tip:', tt.replace(/\s+/g, ' ').slice(0, 90));
    if (!tt) fail('tapping a buff shows no tooltip');
    await shot('hudtips3_touch_buff');
    await page.touchscreen.tap(420, 200); await page.waitForTimeout(200);
    if (await tipText(page)) fail('touch buff tip did not close on a tap elsewhere');
  }
  const btn = await page.evaluate(() => { const { G } = window.VELSCOUR; const t = G.touchUI.btns.find((t) => t.bar > 0 && t.b.offsetParent && G.char.bar[t.bar]); if (!t) return null; const b = t.b; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!btn) fail('no touch skill button'); else {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: btn.x, y: btn.y, id: 1 }] });
    await page.waitForTimeout(700);
    const ht = await tipText(page); console.log('hold tip:', ht.replace(/\s+/g, ' ').slice(0, 120));
    if (!ht) fail('holding a touch skill button shows no tooltip');
    await shot('hudtips4_touch_hold');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    if (await tipText(page)) fail('hold tip stayed after letting go');
  }
  if (errors.length) fail('page errors: ' + errors.join(' | '));
  await browser.close();
  console.log(process.exitCode ? 'FAILED' : 'OK');
})();
