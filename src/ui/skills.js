// Skill tree (spend points, inspect abilities, and assign skills to the bar).
import { G } from '../state.js';
import { el, escapeHtml, fmtDmg } from '../core/util.js';
import { shownDmg, heroDmgLevel } from '../data/depth.js';
import { sfx } from '../core/audio.js';
import { UI, draggable } from './ui.js';
import { skillIcon, skillIconURL } from './icons.js';
import { CLASS_SKILLS, SKILLS, MAX_SKILL_LEVEL, describe, manaCost, rageCost, whirlwindRageCost, whirlwindRageRate, ROW_LEVELS, effLevel } from '../data/skills.js';
import { CLASSES } from '../data/classes.js';
import { elem } from '../gfx/vfx.js';
import { LMB, SLOT_LABELS, freeSlot } from '../data/bar.js';
import { MAX_MASTERY, masteryNeed, masteryMul, masteryTier, TIER_NAMES } from '../game/augments.js';
import { AUGMENTS } from '../data/rings.js';
import { skillUp } from './skillup.js';
import { skillMorphFor, applySkillMorph } from '../data/talents.js';
import { aptitudeMorphTooltip } from './aptitude-morph-tooltip.mjs';
import { effectiveSkillCooldown } from '../game/player.js';
import { recordLegacyEvent, recordLegacySkillState } from '../game/legacy.mjs';

/** A skill's damage range on the shown scale of the hero's depth (data/depth.js). */
const skillDmg = (sk, L) => G.player.skillDamage(sk, L).map((v) => fmtDmg(shownDmg(v, heroDmgLevel(G.char))));
const currentDamageLine = (sk, dmg, E) => sk?.m?.arcDamage && dmg
  ? `<div class="dim" style="font-size:12.5px;margin:4px 0">Damage: <b style="color:${E.glow}">${dmg[0]}-${dmg[1]} ${escapeHtml(E.name)} damage</b></div>`
  : '';

function resourceCostLabel(sk, L) {
  const rage = rageCost(sk, L);
  if (rage) return rage + ' Rage';
  if (sk.classId === 'barbarian' && sk.kind === 'whirl') {
    return whirlwindRageCost(L) + ' Rage to start · ' + whirlwindRageRate(L).toFixed(1) + '/s';
  }
  const mana = manaCost(sk, L);
  return (Number.isInteger(mana) ? mana : mana.toFixed(1)) + ' Mana';
}

/** A skill's mastery: level, tier, an XP bar, its damage multiplier, and the ring augments on it. */
function masteryHtml(sk, compact) {
  const c = G.char, p = G.player, m = (c.mastery && c.mastery[sk.id]) || [1, 0];
  const M = m[0], pct = M >= MAX_MASTERY ? 100 : Math.min(100, (m[1] / masteryNeed(M)) * 100);
  const col = elem(sk.el).glow;
  let h = `<div class="mastery"><span>Mastery <b style="color:${col}">${M}</b>/${MAX_MASTERY} · ${TIER_NAMES[masteryTier(M)]}${compact ? '' : ` · x${masteryMul(M).toFixed(2)} damage`}</span><div class="mbar"><div style="width:${pct.toFixed(1)}%;background:${col}"></div></div></div>`;
  if (!compact) {
    h += '<div class="dim" style="font-size:12px">Skills gain mastery when cast and (more) when their hits kill. Each level adds power; at 25, 100, 250, 500, 750 and 1000 the effects grow bigger and wilder.</div>';
    const aug = p.augFor(sk);
    if (aug) h += `<div style="margin-top:4px;font-size:12px">Ring augments: ${Object.entries(aug).map(([id, pw]) => `<b style="color:${elem(AUGMENTS[id].el).glow}">${AUGMENTS[id].name}</b> <span class="dim">(${pw.toFixed(2)})</span>`).join(', ')}</div>`;
    h += summonAffixDetails(p, sk, aug);
  }
  return h;
}

function summonAffixDetails(player, skill, aug) {
  if (!skill.capabilities?.summoning || !aug) return '';
  const lines = [];
  const capacity = player.summonCapacityBonus(skill);
  if (capacity) lines.push(`Multiplicity: +${capacity} maximum summon capacity for this ability only.`);
  if (aug.colossus) {
    const bonus = player.summonColossusBonus(skill);
    if (bonus.sources) lines.push(`Colossus: +${(bonus.damage * 100).toFixed(1)}% summon damage and +${(bonus.size * 100).toFixed(1)}% summon size (combined damage cap 25%).`);
  }
  return lines.map((line) => `<div class="dim" style="margin-top:3px;font-size:12px">${escapeHtml(line)}</div>`).join('');
}

export { SLOT_LABELS };
let curTree = 0;
let firstSkillTutorialTarget = null;
let firstSkillTutorialGuide = null;
let firstSkillTutorialResizeHandler = null;

function dismissFirstSkillTutorial() {
  if (firstSkillTutorialResizeHandler) window.removeEventListener('resize', firstSkillTutorialResizeHandler);
  firstSkillTutorialResizeHandler = null;
  firstSkillTutorialTarget?.classList.remove('first-skill-highlight');
  firstSkillTutorialTarget = null;
  firstSkillTutorialGuide?.remove();
  firstSkillTutorialGuide = null;
}

function positionFirstSkillTutorial() {
  if (!firstSkillTutorialTarget || !firstSkillTutorialGuide) return;
  const a = firstSkillTutorialTarget.getBoundingClientRect();
  const r = firstSkillTutorialGuide.getBoundingClientRect();
  let x, y;
  if (a.right + 10 + r.width <= innerWidth - 8) { x = a.right + 10; y = a.top - 6; }
  else if (a.left - 10 - r.width >= 8) { x = a.left - r.width - 10; y = a.top - 6; }
  else { x = (innerWidth - r.width) / 2; y = a.bottom + 8 + r.height <= innerHeight - 8 ? a.bottom + 8 : a.top - r.height - 8; }
  firstSkillTutorialGuide.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - r.width - 8)))}px`;
  firstSkillTutorialGuide.style.top = `${Math.round(Math.max(8, Math.min(y, innerHeight - r.height - 8)))}px`;
}

export function showFirstSkillTutorial() {
  const c = G.char;
  if (!c || c.skillTutorialSeen || (c.skillPoints | 0) <= 0 || Object.values(c.skills || {}).some((level) => level > 0)) {
    dismissFirstSkillTutorial();
    return false;
  }
  const button = document.querySelector('#hud-buttons .hbtn[data-act="skills"]');
  if (!button) return false;

  dismissFirstSkillTutorial();
  firstSkillTutorialTarget = button;
  button.classList.add('first-skill-highlight');
  firstSkillTutorialGuide = document.createElement('div');
  firstSkillTutorialGuide.className = 'first-skill-tutorial-guide';
  firstSkillTutorialGuide.innerHTML = '<strong>Choose your first ability</strong><div>Open Mastery with the button or press <b>K</b>. Starting abilities are not equally suited to early combat, so it is strongly recommended that you pick an attack first—a strike, ranged shot, or damaging spell. Any available starting ability is still your choice. Spend your point to learn it; it will be assigned to LMB.</div>';
  document.body.appendChild(firstSkillTutorialGuide);
  firstSkillTutorialResizeHandler = positionFirstSkillTutorial;
  window.addEventListener('resize', firstSkillTutorialResizeHandler);
  positionFirstSkillTutorial();
  G.game?.autosave?.();
  return true;
}

export function canLearn(sk) {
  const c = G.char;
  const cur = c.skills[sk.id] || 0;
  if (c.skillPoints <= 0) return 'No skill points';
  if (cur >= MAX_SKILL_LEVEL) return 'Maxed';
  if (c.level < sk.reqLevel) return `Requires level ${sk.reqLevel}`;
  if (sk.prereq && !(c.skills[sk.prereq] > 0)) return `Requires ${SKILLS[sk.prereq].name}`;
  return null;
}

/** Points a click spends: Shift +5, Ctrl / Cmd / Alt as many as it takes (max level or no points left). */
export const clickPoints = (e) => (e && (e.ctrlKey || e.metaKey || e.altKey) ? Infinity : e && e.shiftKey ? 5 : 1);

/** Put up to `n` points into a skill (stops at its max level or when the points run out). */
export function learn(sk, n = 1) {
  const why = canLearn(sk);
  if (why) { UI.log(why, '#ff8080'); sfx('error'); return; }
  const c = G.char;
  const pointsBefore=c.skillPoints;
  const first = !c.skills[sk.id];
  const firstCharacterSkill = first && !Object.values(c.skills).some((level) => level > 0);
  for (let k = 0; k < n && !canLearn(sk); k++) { c.skills[sk.id] = (c.skills[sk.id] || 0) + 1; c.skillPoints--; }
  if (firstCharacterSkill && c.skills[sk.id] > 0) {
    c.skillTutorialSeen = true;
    dismissFirstSkillTutorial();
  }
  sfx('buff');
  skillUp(sk, c.skills[sk.id]);
  if (first) {
    const slot = firstCharacterSkill && !c.bar[LMB] ? LMB : freeSlot(c.bar);
    if (slot >= 0) { c.bar[slot] = sk.id; UI.log(`<b>${escapeHtml(sk.name)}</b> assigned to slot ${SLOT_LABELS[slot]}.`, '#ffd860'); }
  }
  G.player.recompute();
  const spent=Math.max(0,pointsBefore-c.skillPoints);
  if(spent)recordLegacyEvent('skillInvest',{classId:c.classId,amount:spent});
  recordLegacySkillState(c);
  UI.refresh();
  G.game.autosave();
}

export const respecCost = (lv) => 50 * lv * 2;

/** Refund every skill point (granted skills keep their free rank) for 100 gold x level. Mastery stays. */
export function respec() {
  const c = G.char, cost = respecCost(c.level);
  let refund = 0;
  for (const [id, lv] of Object.entries(c.skills)) {
    const keep = c.granted && c.granted[id] ? Math.min(1, lv) : 0;
    refund += lv - keep;
    if (keep) c.skills[id] = keep; else delete c.skills[id];
  }
  c.skillPoints += refund;
  c.gold -= cost;
  c.bar = c.bar.map((id) => (id && c.skills[id] > 0 ? id : null));
  if (!c.bar[0]) {
    const clsSkills = CLASS_SKILLS[c.classId] || [];
    const def = clsSkills.find((s) => s.m.free && c.skills[s.id] > 0) || clsSkills.find((s) => c.skills[s.id] > 0);
    if (def) c.bar[0] = def.id;
  }
  sfx('buff');
  UI.log(`Skills reset: <b>${refund}</b> skill points refunded for ${cost.toLocaleString()} gold.`, '#ffd860');
  G.player.recompute();
  UI.refresh();
  G.game.autosave();
}

function respecDialog() {
  const c = G.char, cost = respecCost(c.level);
  const spent = Object.entries(c.skills).reduce((a, [id, lv]) => a + lv - (c.granted && c.granted[id] ? Math.min(1, lv) : 0), 0);
  if (!spent) { UI.log('No skill points to refund.', '#ff8080'); sfx('error'); return; }
  if (c.gold < cost) { UI.log(`Respec costs ${cost.toLocaleString()} gold.`, '#ff8080'); sfx('error'); return; }
  UI.confirm('Respec Skills', `Refund all <b>${spent}</b> spent skill points for <b class="gold-text">${cost.toLocaleString()} gold</b> (100 x level)? Skill mastery is kept.`, respec, 'Respec');
}

export function assign(slotIdx, skillId) {
  const c = G.char;
  const prev = c.bar.indexOf(skillId);
  if (prev >= 0 && prev !== slotIdx) c.bar[prev] = c.bar[slotIdx] || null;
  c.bar[slotIdx] = skillId;
  sfx('ui');
  UI.refresh();
  G.game.autosave();
}

export function skillDetail(sk) {
  const p = G.player, c = G.char;
  const box = el('div', 'skill-detail');
  if (!sk) { box.innerHTML = '<div class="dim">Select a skill to see what it does. Drag learned skills onto your skill bar, or use the buttons to assign them.</div>'; return box; }
  const morph = skillMorphFor(p, sk);
  const effSk = morph ? applySkillMorph(sk, morph) : sk;
  const base = c.skills[sk.id] || 0;
  const L = effLevel(p, sk);
  const E = elem(effSk.el);
  const showL = Math.max(1, L);
  const dmg = skillDmg(sk, showL);
  const tags = [sk.kind, E.name, CLASSES[sk.classId].trees[sk.tree]].map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
  let h = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
    <img src="${skillIconURL(sk)}" alt="" style="width:48px;height:48px;border-radius:5px;border:1px solid #6b4e28;flex-shrink:0">
    <div><h3 style="margin:0 0 3px">${escapeHtml(sk.name)}</h3><div>${tags}</div></div>
  </div>`;
  h += `<div class="dim" style="margin:4px 0">Level ${base}${L > base ? ` <span style="color:#8fb4ff">(+${L - base})</span>` : ''} / ${MAX_SKILL_LEVEL} · Requires character level ${sk.reqLevel}${sk.prereq ? ` · Requires ${escapeHtml(SKILLS[sk.prereq].name)}` : ''}</div>`;
  const currentEffCd = effectiveSkillCooldown(p, sk, morph);
  h += `<p style="margin:6px 0">${describe(effSk, showL, dmg, { baseSkill: sk, effectiveCooldown: currentEffCd > 0 ? currentEffCd : 2, internalCooldown: currentEffCd > 0 ? 0 : 2, comboPoints: p.rogue?.cp || 0 })}</p>`;
  h += aptitudeMorphTooltip(morph);
  const rc = rageCost(sk, showL), effCd = effectiveSkillCooldown(p, sk, morph);
  h += currentDamageLine(sk, dmg, E);
  h += `<div class="dim">${rc || (sk.classId === 'barbarian' && sk.kind === 'whirl') ? 'Rage' : 'Mana'}: <b style="color:${rc || (sk.classId === 'barbarian' && sk.kind === 'whirl') ? '#ff9933' : '#8fb4ff'}">${resourceCostLabel(sk, showL)}</b>${effCd ? ` · Cooldown: <b>${effCd.toFixed(1)}s</b>` : ''}</div>`;
  if (base < MAX_SKILL_LEVEL) {
    const nd = skillDmg(sk, Math.max(1, L + 1));
    h += `<div class="dim" style="margin-top:4px;font-size:12px">Next level: ${nd[0]}–${nd[1]} damage, ${resourceCostLabel(sk, L + 1)}</div>`;
  }
  if (base) h += masteryHtml(effSk);
  h += `<div class="dim" style="font-size:12px;margin-top:2px">Synergy: +1.5% damage per point in other ${escapeHtml(CLASSES[sk.classId].trees[sk.tree])} skills (now x${p.synergy(sk).toFixed(2)})</div>`;
  box.innerHTML = h;
  const row = el('div', 'row');
  row.style.marginTop = '8px';
  const why = canLearn(sk);
  const lb = el('button', 'btn small', base ? 'Upgrade (+1)' : 'Learn');
  lb.disabled = !!why;
  lb.title = why || 'Shift-click: +5 · Ctrl-click: as many as it takes';
  lb.onclick = (e) => learn(sk, clickPoints(e));
  row.appendChild(lb);
  // more at once: +5, and up to its max level (or as far as the points go)
  if (!why && c.skillPoints > 1) {
    const room = Math.min(c.skillPoints, MAX_SKILL_LEVEL - base);
    if (room >= 5) { const b5 = el('button', 'btn small', '+5'); b5.onclick = () => learn(sk, 5); row.appendChild(b5); }
    if (room > 1) { const bm = el('button', 'btn small', `Max (+${room})`); bm.title = 'As many points as it takes to max this skill, or all you have'; bm.onclick = () => learn(sk, room); row.appendChild(bm); }
  }
  if (why && why !== 'No skill points') row.appendChild(el('span', 'dim', why));
  box.appendChild(row);
  if (L > 0) {
    box.appendChild(el('div', 'dim', 'Assign to slot:'));
    const ar = el('div', 'assign-row');
    SLOT_LABELS.forEach((lab, i) => {
      const b = el('button', 'btn small' + (c.bar[i] === sk.id ? ' red' : ''), lab);
      b.onclick = () => assign(i, sk.id);
      ar.appendChild(b);
    });
    box.appendChild(ar);
  }
  return box;
}

/** A short tooltip for a skill on the bar (or a buff it gave): icon, live calculations, cost and cooldown. */
export function skillBriefTip(sk, extra = '') {
  if (!sk) return '';
  const p = G.player, c = G.char;
  const morph = skillMorphFor(p, sk);
  const effSk = morph ? applySkillMorph(sk, morph) : sk;
  const L = Math.max(1, effLevel(p, sk)), base = c.skills[sk.id] || 0;
  const effCd = effectiveSkillCooldown(p, sk, morph), dmg = skillDmg(sk, L);
  const cost = resourceCostLabel(sk, L);
  return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
    <img src="${skillIconURL(sk)}" alt="" style="width:34px;height:34px;border-radius:4px;border:1px solid #6b4e28;flex-shrink:0">
    <div><div class="tt-name" style="color:var(--gold-bright)">${escapeHtml(sk.name)}</div>
    <div class="dim" style="font-size:12px">Level ${base}${L > base ? ` <span style="color:#8fb4ff">(+${L - base})</span>` : ''} · ${escapeHtml(elem(effSk.el).name)} ${escapeHtml(sk.kind)}</div></div>
  </div>${extra}<div style="margin:4px 0;line-height:1.4">${describe(effSk, L, dmg, { baseSkill: sk, effectiveCooldown: effCd > 0 ? effCd : 2, internalCooldown: effCd > 0 ? 0 : 2, comboPoints: p.rogue?.cp || 0 })}</div>
  ${aptitudeMorphTooltip(morph)}
  ${currentDamageLine(sk, dmg, elem(effSk.el))}
  <div class="dim" style="font-size:12.5px">Cost: <b>${cost}</b>${effCd ? ` · Cooldown: <b>${effCd.toFixed(1)}s</b>` : ''}</div>`;
}

export function skillTooltip(sk) {
  if (!sk) return '';
  const p = G.player, c = G.char;
  const morph = skillMorphFor(p, sk);
  const effSk = morph ? applySkillMorph(sk, morph) : sk;
  const base = c.skills[sk.id] || 0;
  const L = effLevel(p, sk);
  const E = elem(effSk.el);
  const showL = Math.max(1, L);
  const dmg = skillDmg(sk, showL);
  const tags = [sk.kind, E.name, CLASSES[sk.classId].trees[sk.tree]].map((t) => `<span class="tt-skill-tag">${escapeHtml(t)}</span>`).join('');
  let h = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:5px">
    <img src="${skillIconURL(sk)}" alt="" style="width:44px;height:44px;border-radius:5px;border:1px solid #6b4e28;flex-shrink:0">
    <div style="min-width:0">
      <div class="tt-name" style="color:var(--gold-bright);margin-bottom:2px">${escapeHtml(sk.name)}</div>
      <div>${tags}</div>
    </div>
  </div>`;
  h += `<div class="dim" style="font-size:12px;margin:3px 0">Level <b style="color:#f3e5c8">${base}</b>${L > base ? ` <span style="color:#8fb4ff">(+${L - base})</span>` : ''} / ${MAX_SKILL_LEVEL} · Req. Lv ${sk.reqLevel}${sk.prereq ? ` · Needs ${escapeHtml(SKILLS[sk.prereq].name)}` : ''}</div>`;
  const currentEffCd = effectiveSkillCooldown(p, sk, morph);
  h += `<div style="margin:6px 0;line-height:1.4">${describe(effSk, showL, dmg, { baseSkill: sk, effectiveCooldown: currentEffCd > 0 ? currentEffCd : 2, internalCooldown: currentEffCd > 0 ? 0 : 2, comboPoints: p.rogue?.cp || 0 })}</div>`;
  h += aptitudeMorphTooltip(morph);
  h += currentDamageLine(sk, dmg, E);
  const rc = rageCost(sk, showL), effCd = effectiveSkillCooldown(p, sk, morph);
  h += `<div class="dim" style="font-size:13px">${rc || (sk.classId === 'barbarian' && sk.kind === 'whirl') ? 'Rage' : 'Mana'}: <b style="color:${rc || (sk.classId === 'barbarian' && sk.kind === 'whirl') ? '#ff9933' : '#8fb4ff'}">${resourceCostLabel(sk, showL)}</b>${effCd ? ` · Cooldown: <b>${effCd.toFixed(1)}s</b>` : ''}</div>`;
  if (base < MAX_SKILL_LEVEL) {
    const nd = skillDmg(sk, Math.max(1, L + 1));
    h += `<div class="dim" style="margin-top:3px;font-size:12px">Next level: ${nd[0]}–${nd[1]} damage, ${resourceCostLabel(sk, L + 1)}</div>`;
  }
  if (base) {
    h += `<div style="margin-top:5px">${masteryHtml(effSk, true)}</div>`;
    const aug = p.augFor(effSk);
    if (aug) h += `<div style="margin-top:3px;font-size:12px">Ring augments: ${Object.entries(aug).map(([id, pw]) => `<b style="color:${elem(AUGMENTS[id].el).glow}">${AUGMENTS[id].name}</b> <span class="dim">(${pw.toFixed(2)})</span>`).join(', ')}</div>`;
    h += summonAffixDetails(p, effSk, aug);
  }
  h += `<div class="dim" style="font-size:11.5px;margin-top:4px">Synergy: +1.5% dmg per point in ${escapeHtml(CLASSES[sk.classId].trees[sk.tree])} (x${p.synergy(sk).toFixed(2)})</div>`;

  const actions = [];
  const why = canLearn(sk);
  if (c.skillPoints > 0) {
    h += `<div class="tt-skill-up">`;
    h += `<div class="tt-skill-pts"><span class="dim">Skill Points Available:</span> <b class="gold-text">${c.skillPoints}</b></div>`;
    if (!why) {
      h += `<div class="tt-skill-btns">`;
      const addAct = (label, fn, title = '') => {
        const idx = actions.length;
        actions.push({ label, fn, keepOpen: true });
        h += `<button type="button" class="btn small" data-tt-act="${idx}"${title ? ` title="${escapeHtml(title)}"` : ''}>${escapeHtml(label)}</button>`;
      };
      addAct(base ? 'Upgrade (+1)' : 'Learn (+1)', (e) => learn(sk, clickPoints(e)), 'Shift-click: +5 · Ctrl-click: max');
      const room = Math.min(c.skillPoints, MAX_SKILL_LEVEL - base);
      if (room >= 5) addAct('+5', () => learn(sk, 5));
      if (room > 1) addAct(`Max (+${room})`, () => learn(sk, room));
      h += `</div>`;
    } else {
      h += `<div style="font-size:12px;color:${why === 'Maxed' ? '#ffd34a' : '#ff8080'}">${escapeHtml(why === 'Maxed' ? 'Max Rank Reached (20/20)' : why)}</div>`;
    }
    h += `</div>`;
  } else if (!base && why && why !== 'No skill points') {
    h += `<div style="margin-top:6px;font-size:12px;color:#ff8080">${escapeHtml(why)}</div>`;
  }

  if (L > 0) {
    h += `<div class="tt-sep" style="margin-top:8px"></div><div class="dim" style="font-size:11.5px">Assign to slot:</div><div class="assign-row">`;
    SLOT_LABELS.forEach((lab, i) => {
      const idx = actions.length;
      actions.push({ label: lab, fn: () => assign(i, sk.id), keepOpen: true });
      h += `<button type="button" class="btn small${c.bar[i] === sk.id ? ' red' : ''}" data-tt-act="${idx}">${escapeHtml(lab)}</button>`;
    });
    h += `</div>`;
  }

  return { html: h, actions, interactive: true };
}

function makeDrag(node, sk) {
  draggable(node, {
    key: 'skill:' + sk.id,
    data: () => ((G.char.skills[sk.id] || 0) > 0 ? { type: 'skill', id: sk.id } : null),
    icon: () => skillIconURL(sk),
    onDouble: (e) => learn(sk, clickPoints(e)),
    onRight: (e) => learn(sk, clickPoints(e)),
  });
}

export function renderTree(body) {
  const c = G.char;
  body.innerHTML = '';
  const C = CLASSES[c.classId];
  const head = el('div', 'row');
  head.style.justifyContent = 'space-between';
  head.innerHTML = `<span>Skill Points: <b class="gold-text" style="font-size:18px">${c.skillPoints}</b></span>`;
  const rb = el('button', 'btn small respec-btn', `Respec (${respecCost(c.level).toLocaleString()}g)`);
  rb.title = 'Refund all spent skill points: 100 gold x level';
  if (c.gold < respecCost(c.level)) rb.style.opacity = '.45';
  rb.onclick = () => { sfx('ui'); respecDialog(); };
  const mb = el('button', 'btn small', 'Macros');
  mb.title = 'Cast several skills with one key (ui/macros.js)';
  mb.onclick = () => G.ui.macros.open();
  const tbBtn = el('button', 'btn small', `Aptitude (T)${c.talentPoints > 0 ? ` [${c.talentPoints}]` : ''}`);
  tbBtn.title = 'Open Aptitude (T)';
  tbBtn.onclick = () => {
    sfx('ui');
    UI.closePanel('tree');
    import('./talents.js').then(({ toggleTalents }) => toggleTalents());
  };
  const btns = el('span', 'row');
  btns.append(tbBtn, mb, rb);
  head.appendChild(btns);
  body.appendChild(head);
  const tabs = el('div', 'tabs');
  C.trees.forEach((t, i) => {
    const pts = CLASS_SKILLS[c.classId].filter((s) => s.tree === i).reduce((a, s) => a + (c.skills[s.id] || 0), 0);
    const tb = el('div', 'tab' + (i === curTree ? ' active' : ''), `${escapeHtml(t)} <span class="dim">(${pts})</span>`);
    tb.onclick = () => { curTree = i; sfx('ui'); UI.refresh(); };
    tabs.appendChild(tb);
  });
  body.appendChild(tabs);
  const stage = el('div', 'tree-stage');
  const grid = el('div', 'tree');
  const skills = CLASS_SKILLS[c.classId].filter((s) => s.tree === curTree);
  for (const sk of skills) {
    const lv = c.skills[sk.id] || 0;
    const node = el('div', 'snode');
    node.style.gridColumn = sk.col + 1; node.style.gridRow = (sk.gridRow ?? sk.row) + 1;
    const icon = skillIcon(sk, 64);
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    cv.getContext('2d').drawImage(icon, 0, 0);
    node.appendChild(cv);
    const why = canLearn(sk);
    if (!lv && why && why !== 'No skill points') node.classList.add('locked');
    if (!why) node.classList.add('avail');
    if (lv) node.classList.add('has');
    if ((sk.gridRow ?? sk.row) > 0) node.appendChild(el('div', 'link'));
    node.appendChild(el('span', 'lvl', String(lv)));
    const M = lv && c.mastery && c.mastery[sk.id] ? c.mastery[sk.id][0] : 0;
    if (M > 1) node.appendChild(el('span', 'mlvl', String(M)));
    makeDrag(node, sk);
    UI.tip(node, () => skillTooltip(sk), { interactive: true, key: 'skill:' + sk.id });
    grid.appendChild(node);
  }
  for (let r = 0; r < Math.ceil(skills.length / 3); r++) {
    const lv = ROW_LEVELS[Math.min(2, r)];
    const lab = el('div', 'tree-row-lbl', `Lv ${lv}`);
    lab.style.gridColumn = 1; lab.style.gridRow = r + 1;
    lab.style.position = 'relative'; lab.style.left = '-40px'; lab.style.alignSelf = 'center'; lab.style.pointerEvents = 'none';
    lab.style.width = '0'; lab.style.whiteSpace = 'nowrap';
    grid.appendChild(lab);
  }
  stage.appendChild(grid);
  stage.appendChild(el('div', 'dim tree-hint', G.touch ? 'Tap a skill to inspect, upgrade & assign' : 'Hover a skill to inspect & upgrade · double/right-click to learn · drag to bar'));
  body.appendChild(stage);
}

export function toggleTree() {
  if (UI.isOpen('tree')) UI.closePanel('tree');
  else UI.openPanel('tree', 'Mastery', renderTree);
}
