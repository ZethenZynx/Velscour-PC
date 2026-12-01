// The top-of-screen ticker (src/ui/ticker.js) must not run non-stop: a burst of everyday notices puts only a couple on the
// bar (the rest go to the log lines), near copies (an event's headline + its log line) run once, long lines are cut to their
// gist, a newer count replaces the queued one, warnings always get through, auto-play/loot stay in the log by default.
//   node tools/tests/ticker.js [mobile]
const { openGame, report } = require('./harness');
const mobile = process.argv.includes('mobile');
(async () => {
  const { browser, page, errors, shot } = await openGame(mobile ? { width: 844, height: 390, mobile: true } : {});
  const fails = [];
  const r = await page.evaluate(async () => {
    const { G, game } = window.VELSCOUR; await game.newChar('wizard', 'Ticker'); G.settings.ticker = true; G.settings.tkInfo = true; G.settings.tkQuest = true; G.mode = 'game';
    const { UI } = await import('/src/ui/ui.js'); const T = await import('/src/ui/ticker.js'); const t = T.ticker();
    const out = {}, onBar = () => t.calls.map((c) => c.el.textContent), logN = () => UI.logEl.children.length;
    const reset = () => { t.clear(); UI.clearLog(); };
    reset(); for (let i = 0; i < 15; i++) UI.log(`Something ordinary number ${i} happened over there by the well`);
    out.burst = { bar: onBar().length, log: logN() };
    reset(); UI.centerMsg('HARVEST FESTIVAL', 'The Hollow celebrates! Free potions for the hero.');
    UI.log('Harvest Festival: The Hollow celebrates! Free potions for the hero. Received 2 healing, 1 mana and 1 rejuvenation potion.');
    out.pair = { bar: onBar(), log: logN() };
    reset(); UI.log('A Golden Scarab! Click it before it gets away: each gilded critter is worth a big sum of experience (a Golden Scarab, a pile of gold), and auto-play leaves them to you.');
    out.long = onBar()[0] || '';
    reset(); UI.log('First notice to fill the lane up front.'); UI.centerMsg('[Trial] The trees wake: wave 2/5!', '', 2, { kind: 'quest' }); UI.centerMsg('[Trial] The trees wake: wave 3/5!', '', 2, { kind: 'quest' });
    out.count = onBar();
    reset(); for (let i = 0; i < 6; i++) UI.log(`Plain notice ${i} for the budget test here`); for (const w of ['Beware the slam', 'Dodge the frost nova', 'Get behind the pillar', 'The boss is enraged']) UI.centerMsg(w, '', 2, { kind: 'warn' });
    out.warn = onBar().filter((x) => /^warning/i.test(x)).length;
    reset(); UI.log('Auto-play restocked potions for 120 gold.'); UI.log('Picked up 54 gold');
    out.auto = { bar: onBar().length, log: logN() };
    reset(); UI.log('Zeal mastery 2.');
    // (the budget: three everyday notices per 30 s, even when the bar is free)
    reset(); let n = 0; for (const m of ['The well is dry today', 'A raven calls from the old oak', 'Market prices rose', 'Fog rolls over the river', 'The bells toll at noon', 'A cart lost a wheel']) { UI.log(m); n += t.calls.length; for (const c of t.calls) c.el.remove(); t.calls = []; }
    out.budget = n;
    reset(); UI.centerMsg('THE DARK FOREST', 'Depth 3'); return out;
  });
  console.log(JSON.stringify(r, null, 1));
  if (r.burst.bar > 2 || r.burst.log < 6) fails.push(`burst: ${r.burst.bar} on the bar, ${r.burst.log} log lines`);
  if (r.pair.bar.length !== 1) fails.push(`headline + line of one event ran ${r.pair.bar.length} times`);
  if (r.long.length > 110) fails.push(`long line not cut: ${r.long.length} chars`);
  if (r.count.length !== 2 || !/3\/5/.test(r.count[1])) fails.push(`count not replaced: ${r.count}`);
  if (r.warn !== 4) fails.push(`warnings dropped: ${r.warn}/4`);
  if (r.auto.bar !== 0 || r.auto.log !== 2) fails.push(`auto/loot on the bar by default: ${JSON.stringify(r.auto)}`);
  if (r.budget !== 3) fails.push(`budget let ${r.budget} notices through (want 3)`);
  await page.waitForTimeout(600); await shot(`ticker${mobile ? '_mobile' : ''}`);
  if (fails.length) { console.log('FAIL\n' + fails.join('\n')); process.exitCode = 1; } else console.log('ticker OK');
  report(errors); await browser.close();
})();
