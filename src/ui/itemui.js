// Item cells and tooltip HTML.
import { G } from '../state.js';
import { el, escapeHtml, fmtInt, fmtDmg } from '../core/util.js';
import { shownWeapon, shownDmg, heroDmgLevel } from '../data/depth.js';
import { SKILLS, effLevel } from '../data/skills.js';
import { itemName, itemBaseLine, itemColor, itemDmg, itemArmor, statLabel, EQUIPMENT_TIERS, equipmentTierOf, socketCapacityOf, GEMS, gemStats, gemName, LEGENDARY, legendaryDesc, powerLevel, legendaryPowerLevel, itemSellValue, SLOT_NAMES, potionDescription, MAX_GEM_TIER, augTarget, itemReqStat, charEffectiveStat, STAT_NAMES, equipmentClassIds } from '../data/items.js';
import { AUGMENTS, describeAugment } from '../data/rings.js';
import { elem } from '../gfx/vfx.js';
import { CLASSES } from '../data/classes.js';
import { itemIconURL } from './icons.js';
import { finishOf, gearFxOf } from '../core/gearart.js';
import { readSheet, sheetTempo } from '../data/tabs.js';
import { keyName } from '../data/melodies.js';
import { RELIC_COLORS, RELIC_NAMES, SIGILS, SIGIL_MAX, sigilStats, sigilCap, sigilMinDepth } from '../data/items.js';
import { COVENANT_BY_ID, PIECE_BY_ID, POWERS, GLYPHWORDS, glyphOf, wornSets, relicBonuses, powerText, lineValue, TUNE } from '../data/relics.js';
import { bestEquipmentReplacement, canRecreateGlyphword, equipmentChangeBand, equipmentStatsWithoutSocketedGemBonuses } from '../game/equipment-recommendations.js';

// weapon figures (an item's Damage, flat weapon damage) on the weapon scale of the hero's depth (data/depth.js); thorns
// are already on the shown scale (combat.js)
const shown = (v) => fmtDmg(shownWeapon(v, heroDmgLevel(G.char)));
const label = (s, v, trees) => statLabel(s, s === 'flatDmg' ? shown(v) : v, trees);

/** A damaging augment's damage on this hero, on the shown scale: its share of the targeted skill's hit (or of the
 *  plaque's Attack, for "all skills" and kinds), so a ring reads like a skill ("≈ 9.4K a meteor"). */
function augDamage(p, a, A) {
  if (!p || !A.hit) return '';
  const sk = a.sk && SKILLS[a.sk];
  let base = 0, on = '';
  if (sk && (p.char.skills[a.sk] || 0) > 0) { const d = p.skillDamage(sk, Math.max(1, effLevel(p, sk))); base = (d[0] + d[1]) / 2; on = `${sk.name}'s`; }
  else if (!sk && G.ui.hud && G.ui.hud.sheet) { base = G.ui.hud.sheet.atk; on = 'your Attack'; }
  if (!(base > 0)) return '';
  const [k, what] = A.hit(a.pow), L = heroDmgLevel(p.char);
  return `<div class="tt-augdmg">≈ <b>${fmtDmg(shownDmg(base * k, L))}</b> ${escapeHtml(what)} <span class="dim">(on ${escapeHtml(on)} ${fmtDmg(shownDmg(base, L))} hit)</span></div>`;
}

export function itemCell(item) {
  const d = el('div', 'itemicon');
  if (!item) return d;
  const img = new Image();
  img.src = itemIconURL(item);
  img.draggable = false;
  const orbFrameScale = item.type === 'orb' ? 578 / 418 : 1;
  img.style.width = `${orbFrameScale * 100}%`; img.style.height = `${orbFrameScale * 100}%`; img.style.imageRendering = item.type === 'orb' ? 'auto' : 'pixelated';
  if (item.type === 'orb') { img.style.flex = '0 0 auto'; img.style.maxWidth = 'none'; img.style.maxHeight = 'none'; }
  d.appendChild(img);
  if (item.type === 'gem' && (item.count || 1) > 1) d.appendChild(el('span', 'stack', 'x' + item.count));
  if (item.upg) d.appendChild(el('span', 'upg', '+' + item.upg));
  if (item.type === 'gear' && item.sockets) {
    const s = el('div', 'socks');
    for (let i = 0; i < item.sockets; i++) s.appendChild(el('i', item.gems[i] ? 'f' : ''));
    d.appendChild(s);
  }
  if (item.unid) d.appendChild(el('span', 'upg', '?'));
  if (item.type === 'gear') {
    const tier = equipmentTierOf(item) + 1;
    const badge = el('span', 'quality-tier', 'T' + tier);
    badge.title = `Tier ${tier}`;
    badge.style.color = EQUIPMENT_TIERS[tier - 1]?.color || '#fff';
    d.appendChild(badge);
  }
  if (item.locked) { const k = el('span', 'lockb', '🔒'); k.title = 'Locked'; d.appendChild(k); }
  return d;
}

export function rarityClass(item) {
  if (!item) return '';
  if (item.type === 'gem') return GEMS[item.gem].sigil ? 'rsig' : ''; // Gems keep their own artwork; gear quality tiers do not tint their slots.
  if (item.type !== 'gear') return 'r0';
  if (item.relic === 'cov') return 'r' + equipmentTierOf(item);
  if (item.relic) return 'r' + item.relic;
  return glyphOf(item) ? 'rglyph' : 'r' + equipmentTierOf(item);
}

export function itemTooltip(item, opts = {}) {
  if (!item) return '';
  const p = G.player;
  const trees = p ? CLASSES[p.classId].trees : null;
  const col = itemColor(item);
  let h = `<div class="tt-name" style="color:${col}">${escapeHtml(item.unid ? 'Unidentified ' + SLOT_NAMES[item.slot] : itemName(item))}</div>`;
  if (item.locked) h += '<div class="tt-base" style="color:#ffd860">🔒 Locked: you can\'t sell or drop this item</div>';
  if (item.type === 'gem' && GEMS[item.gem].sigil) {
    const r = item.tier, S = SIGILS[r];
    h += `<div class="tt-base">Sigil Stone · Rank ${r + 1} of ${SIGIL_MAX + 1} · drops from Depth ${sigilMinDepth(r)} onward${item.count > 1 ? ` · Stack of ${item.count}` : ''}</div><div class="tt-sep"></div>`;
    for (const [where, slot] of [['Weapon', 'weapon'], ['Armor, helm, shield', 'body'], ['Ring', 'ring']]) for (const [s, v] of sigilStats(r, slot)) h += `<div class="tt-gem">${where}: ${escapeHtml(label(s, v, trees))}</div>`;
    const uses = GLYPHWORDS.filter((w) => w.sig.includes(r)).map((w) => w.name);
    h += `<div class="tt-sep"></div><div class="dim">Socket this Sigil like a gem. Existing Glyphword recipes need 2–6 Tier 1 sockets, but Tier 1 gear now allows at most 1, so these recipes cannot currently be crafted.${uses.length ? ` This Sigil appears in: ${uses.slice(0, 4).map(escapeHtml).join(', ')}${uses.length > 4 ? '…' : ''}.` : ''}${r < SIGIL_MAX ? ` Fuse 3 at the Gem Forge for one ${SIGILS[r + 1].name}.` : ''}</div>`;
    void S;
  } else if (item.type === 'gem') {
    const g = GEMS[item.gem];
    h += `<div class="tt-base">${g.special ? 'Rare Pattern Gem' : 'Gem'} · Grade ${item.tier + 1}/${MAX_GEM_TIER + 1}${item.count > 1 ? ` · Stack of ${item.count}` : ''}</div>`;
    for (const [s, v] of gemStats(item.gem, item.tier)) h += `<div class="tt-gem">${escapeHtml(label(s, v, trees))}</div>`;
    h += `<div class="tt-sep"></div><div class="dim">Drag onto gear with a free socket to insert.${item.tier < MAX_GEM_TIER ? ' Fuse 3 (or refine 1) at the Gem Forge (Gem Merchant) for the next grade.' : ''}</div>`;
  } else if (item.type === 'potion') {
    h += `<div class="dim">${potionDescription(item.kind, item.rank || 1)}</div>`;
  } else if (item.type === 'sheet') {
    const r = item.text.trim() ? readSheet(item.text) : null;
    h += `<div class="tt-base">Music Sheet · ${item.inked ? 'Locked' : r ? 'Draft' : 'Blank'}</div>`;
    if (r && r.ev) h += `<div>${fmtInt(r.ev.length)} notes · ${keyName(r.key)} · ${sheetTempo(item, r)} BPM</div>`;
    else if (r) h += `<div style="color:#ff8080">${escapeHtml(r.err)}</div>`;
    h += `<div class="tt-sep"></div><div class="dim">${item.inked ? "A Bard loads it into one of his five Tabs: every note his skills write takes the song's next note, whichever skill wrote it." : "Paste tablature or note names onto it, then lock it to play. Right-click or use 'Lock & Equip' to load into a Tab."}</div>`;
  } else if (item.type === 'banner_kit') {
    h += `<div class="tt-base">Banner Customization Kit · Lancer Only</div>`;
    h += `<div class="dim">Sold by Fortunato the Gambler. Open the kit to tailor the cloth silhouette, field colors, heraldic patterns, and crest of your 3D War Banner.</div>`;
    h += `<div class="tt-sep"></div><div class="dim">${G.touch ? 'Tap' : 'Right-click'} or select <b>Customize Banner</b> to open the banner studio.</div>`;
  } else {
    if (item.unid) {
      h += `<div class="tt-base">${SLOT_NAMES[item.slot]} · Item Level ${item.ilvl}</div><div class="dim">Its true nature is revealed once purchased.</div>`;
    } else {
      const gw = glyphOf(item), kind = item.relic || (gw ? 'glyph' : null);
      if (gw) h += `<div class="tt-base" style="color:${RELIC_COLORS.glyph}">'${gw.sig.map((r) => SIGILS[r].name).join(' · ')}'</div>`;
      // Covenant identifies a set, not a fixed quality tier. The previous
      // hard-coded Tier 20 label made correctly scaled low-Rift pieces look like
      // max-tier drops even though their actual rarity was lower.
      const qualityLabel = item.relic === 'cov'
        ? `<b style="color:${EQUIPMENT_TIERS[equipmentTierOf(item)]?.color || '#fff'}">Covenant Set · ${EQUIPMENT_TIERS[equipmentTierOf(item)]?.name || 'Tier 1'}</b>`
        : kind ? `<b style="color:${RELIC_COLORS[kind]}">${RELIC_NAMES[kind]}</b>` : EQUIPMENT_TIERS[equipmentTierOf(item)].name;
      const powerLabel = item.slot === 'trinket'
        ? `<span title="Tier-scaled strength used by this legendary power; trinkets receive no generic equipment power bonus">Legendary scale ${legendaryPowerLevel(item)}</span>`
        : `<span title="Item level plus its equipment tier's power contribution">Power ${powerLevel(item.ilvl, equipmentTierOf(item))}</span>`;
      h += `<div class="tt-base">${escapeHtml(itemBaseLine(item))} · ${qualityLabel} ${SLOT_NAMES[item.slot]} · iLvl ${item.ilvl} · ${powerLabel}</div>`;
      if (item.slot === 'classRelic') h += `<div class="dim">Class Relic · Requires ${escapeHtml(CLASSES[item.classId]?.name || 'its bound class')} · Named ability: ${escapeHtml(LEGENDARY[item.legendary]?.affected || 'unknown')}</div>`;
      if (item.slot === 'weapon' || item.slot === 'offhand') {
        const equipClasses = equipmentClassIds(item).filter((id) => CLASSES[id]);
        if (equipClasses.length) {
          const names = equipClasses.map((id) => CLASSES[id].name).join(', ');
          h += `<div class="dim">Equippable by: ${escapeHtml(names)}</div>`;
          if (p?.classId && !equipClasses.includes(p.classId)) h += `<div style="color:#ff8580">Your ${escapeHtml(CLASSES[p.classId]?.name || 'class')} cannot equip this item.</div>`;
        }
      }
      const fin = finishOf(item), gfx = gearFxOf(item);
      if (fin || gfx) h += `<div class="dim" style="font-style:italic">${fin ? escapeHtml(fin.name) + ' finish' : ''}${fin && gfx ? ' · ' : ''}${gfx ? 'Aura: ' + escapeHtml(gfx.name) : ''}</div>`;
      if (item.dmg) { const [a, b] = itemDmg(item); h += `<div>Damage: <b>${shown(a)}–${shown(b)}</b></div>`; }
      if (item.armor) h += `<div>Armor: <b>${fmtInt(itemArmor(item))}</b></div>`;
      if (item.upg) h += `<div style="color:#ffd34a">Upgraded +${item.upg}</div>`;
      const req = item.req || 1;
      if (p?.char && Number(p.char.level || 0) < req) h += `<div style="color:#ff5050">Requires Level ${req}</div>`;
      const reqStat = itemReqStat(item);
      if (reqStat) {
        const cur = p && p.char ? charEffectiveStat(p.char, reqStat.stat, item.slot) : 0;
        const meets = cur >= reqStat.val;
        h += `<div style="color:${meets ? '#a8977c' : '#ff5050'}">Requires ${reqStat.val} ${STAT_NAMES[reqStat.stat]}${!meets && p ? ` (${cur}/${reqStat.val})` : ''}</div>`;
      }
      h += '<div class="tt-sep"></div>';
      for (const a of item.affixes || []) h += `<div class="tt-line" style="color:${a.implicit ? '#d8d0c0' : a.perk ? '#d8c078' : '#8fb4ff'}">${escapeHtml(label(a.s, a.v, trees))}</div>`;
      for (const a of item.enchant || []) h += `<div class="tt-line" style="color:#d4a9ff">Enchanter: ${escapeHtml(label(a.s, a.v, trees))}</div>`;
      if (item.aug) for (const a of item.aug) {
        const A = AUGMENTS[a.id], col = elem(A.el).glow, has = !a.sk || (p && p.char.skills[a.sk]);
        h += `<div class="tt-aug" style="border-left:3px solid ${col};padding-left:6px;margin:4px 0"><b style="color:${col}">${A.name}</b> <span class="dim">· ${escapeHtml(augTarget(a))}${has ? '' : ' (not learned)'}</span><div style="color:#e8d8b8;font-size:12px">${escapeHtml(describeAugment(a, { itemLevel: item.ilvl }))}</div>${augDamage(p, a, A)}</div>`;
      }
      if (item.legendary) {
        const L = LEGENDARY[item.legendary];
        h += `<div class="tt-leg"><b>${escapeHtml(L.name)}:</b> ${escapeHtml(legendaryDesc(item, p?.classId || null))}${L.classId && CLASSES[L.classId] ? `<div class="dim">Requires ${escapeHtml(CLASSES[L.classId].name)}</div>` : ''}${L.affected ? `<div class="dim">Affects: ${escapeHtml(L.affected)}</div>` : ''}${L.stacking ? `<div class="dim">Stacking: ${escapeHtml(L.stacking)}</div>` : ''}</div>`;
      }
      h += relicLines(item, trees);
      const socketCapacity = socketCapacityOf(item);
      {
        h += `<div class="tt-sep"></div><div class="dim">Sockets: ${item.sockets || 0}/${socketCapacity}</div>`;
        for (let i = 0; i < item.sockets; i++) {
          const g = item.gems[i];
          if (g) h += `<div class="tt-gem">◆ ${escapeHtml(gemName(g.gem, g.tier))}: ${gemStats(g.gem, g.tier, item.slot).map(([s, v]) => escapeHtml(label(s, v, trees))).join(', ')}</div>`;
          else h += '<div class="dim">◇ Empty socket</div>';
        }
      }
    }
  }
  if (!opts.price && !item.locked && ['gear', 'gem', 'sheet', 'banner_kit'].includes(item.type)) {
    const stackNote = item.type === 'gem' && (item.count || 1) > 1 ? ' each' : '';
    h += `<div class="tt-price">Vendor value: ${fmtInt(itemSellValue(item))} gold${stackNote}</div>`;
  }
  if (opts.price) h += `<div class="tt-price">${opts.priceLabel || 'Price'}: ${fmtInt(opts.price)} gold</div>`;
  const hint = typeof opts.hint === 'string'
    ? opts.hint.replace(/Right-click or double-tap to (?:un)?equip/gi, '').replace(/(?:<br\s*\/?\s*>\s*)+/gi, '<br>').trim()
    : opts.hint;
  if (hint && (typeof hint !== 'string' || hint.replace(/<[^>]*>/g, '').trim())) h += `<div class="dim" style="margin-top:4px;font-size:12px">${hint}</div>`;
  if (opts.actions && opts.actions.length) {
    h += '<div class="tt-actions">';
    for (let i = 0; i < opts.actions.length; i++) {
      const act = opts.actions[i];
      h += `<button type="button" class="btn ${act.cls || 'small'}" data-tt-act="${i}">${escapeHtml(act.label)}</button>`;
    }
    h += '</div>';
  }
  return h;
}

/** Build a hover tooltip with the matching currently equipped gear available as a Shift comparison. */
export function itemGearTip(item, opts = {}) {
  if (!item) return { html: '' };
  const c = G.char;
  const canCompare = item.type === 'gear' && !item.unid;
  const replacement = canCompare && c?.equip ? bestEquipmentReplacement(c, item) : null;
  const compare = opts.compare !== undefined ? opts.compare : replacement?.equipped || null;
  const tooltipOpts = { ...opts };
  delete tooltipOpts.compare;
  const compareHtml = replacement ? equipmentReplacementTooltip(item, replacement, c) : '';
  return {
    html: itemTooltip(item, tooltipOpts) + (compare && (Array.isArray(compare) ? compare.length : compare.type === 'gear')
      ? '<div class="tt-compare-hint">Hold Shift to compare equipped gear</div>'
      : ''),
    compareHtml,
  };
}

function equipmentComparisonMetrics(equipped, replacement) {
  const rows = [
    ['Equipment Tier', EQUIPMENT_TIERS[equipmentTierOf(equipped)]?.name, EQUIPMENT_TIERS[equipmentTierOf(replacement)]?.name],
    ['Item Level', String(Number(equipped.ilvl) || 0), String(Number(replacement.ilvl) || 0)],
    ['Socket Capacity', String(socketCapacityOf(equipped)), String(socketCapacityOf(replacement))],
  ].filter(([, before, after]) => before !== after);
  const glyph = glyphOf(equipped);
  if (glyph && !canRecreateGlyphword(replacement, equipped)) rows.push(['Glyphword', glyph.name, 'cannot be recreated']);
  return rows.map(([label, before, after]) => `<div class="tt-compare-metric">${label}: ${escapeHtml(before)} → ${escapeHtml(after)}</div>`).join('');
}

function comparisonEffectRecords(equipment) {
  const groups = new Map();
  const add = (group, id, label, count = true) => {
    if (!groups.has(group)) groups.set(group, new Map());
    const records = groups.get(group);
    const record = records.get(id) || { label, count: 0 };
    record.count = count ? record.count + 1 : 1;
    records.set(id, record);
  };
  for (const item of Object.values(equipment || {})) {
    if (!item || item.type !== 'gear') continue;
    if (item.legendary && LEGENDARY[item.legendary]) {
      const effect = LEGENDARY[item.legendary];
      add(item.slot === 'classRelic' ? 'classRelic' : 'legendary', item.legendary,
        [effect.name, effect.affected].filter(Boolean).join(' — '));
    }
    for (const augment of item.aug || []) {
      const augmentName = AUGMENTS[augment.id]?.name || augment.id;
      const target = augTarget(augment);
      add('augment', `${augment.id}:${augment.sk || augment.kind || 'all'}`, [augmentName, target].filter(Boolean).join(' — '));
    }
    if (item.relic === 'cov' && item.cset) {
      const covenant = COVENANT_BY_ID[item.cset];
      if (covenant) add('covenantSet', item.cset,
        [covenant.name, POWERS[covenant.power]?.name].filter(Boolean).join(' — '), false);
    }
    const glyphword = glyphOf(item);
    if (glyphword) add('glyphword', glyphword.id,
      [glyphword.name, POWERS[glyphword.power]?.name].filter(Boolean).join(' — '));
  }
  for (const [setId, worn] of Object.entries(wornSets(equipment))) {
    const covenant = COVENANT_BY_ID[setId];
    if (!covenant) continue;
    const lastPieceBonus = Math.min(worn.n, covenant.bonus.length + 1);
    for (let pieces = 2; pieces <= lastPieceBonus; pieces++) {
      add('covenantBonus', `${setId}:${pieces}`, `${covenant.name} — ${pieces}-piece bonus`, false);
    }
    if (worn.n >= 5 && covenant.power) {
      add('covenantBonus', `${setId}:power`, `${covenant.name} — ${POWERS[covenant.power]?.name || 'Set power'}`, false);
    }
  }
  return groups;
}

function equipmentSpecialEffectChanges(before, after) {
  const beforeGroups = comparisonEffectRecords(before), afterGroups = comparisonEffectRecords(after);
  const labels = {
    legendary: 'Special effect', classRelic: 'Class Relic effect', augment: 'Skill augment',
    covenantSet: 'Covenant set', covenantBonus: 'Covenant bonus', glyphword: 'Glyphword',
  };
  const rows = [];
  for (const group of Object.keys(labels)) {
    const oldRecords = beforeGroups.get(group) || new Map(), newRecords = afterGroups.get(group) || new Map();
    const removed = [], gained = [];
    for (const [id, record] of oldRecords) {
      const count = Math.max(0, record.count - (newRecords.get(id)?.count || 0));
      for (let i = 0; i < count; i++) removed.push(record.label);
    }
    for (const [id, record] of newRecords) {
      const count = Math.max(0, record.count - (oldRecords.get(id)?.count || 0));
      for (let i = 0; i < count; i++) gained.push(record.label);
    }
    if (!removed.length && !gained.length) continue;
    const format = (entries, cls) => entries.length
      ? entries.map((name) => `<span class="${cls}">${escapeHtml(name)}</span>`).join(', ')
      : '<span class="tt-effect-none">None</span>';
    rows.push(`<div class="tt-compare-metric tt-special-effect-change"><span class="dim">${labels[group]}:</span> ${format(removed, 'tt-effect-removed')} → ${format(gained, 'tt-effect-gained')}</div>`);
  }
  return rows.join('');
}

function equipmentReplacementTooltip(item, choice, character) {
  const current = choice.equipped;
  const changes = new Map();
  const addItemStats = (candidate, sign) => {
    for (const [stat, value] of equipmentStatsWithoutSocketedGemBonuses(candidate, character.classId)) changes.set(stat, (changes.get(stat) || 0) + sign * Number(value || 0));
  };
  addItemStats(item, 1);
  if (current) addItemStats(current, -1);
  const armorDelta = itemArmor(item) - (current ? itemArmor(current) : 0);
  if (Math.abs(armorDelta) > 0.001) changes.set('$armor', armorDelta);
  const previousDamage = current?.dmg ? itemDmg(current) : [0, 0];
  const replacementDamage = item?.dmg ? itemDmg(item) : [0, 0];
  for (const [index, name] of [[0, 'Minimum Weapon Damage'], [1, 'Maximum Weapon Damage']]) {
    const delta = replacementDamage[index] - previousDamage[index];
    if (Math.abs(delta) > 0.001) changes.set(`$damage-${index}`, delta);
  }

  const equipmentWith = (candidate) => ({ ...character.equip, [choice.slot]: candidate || null });
  const effectLines = equipmentSpecialEffectChanges(equipmentWith(current), equipmentWith(item));
  const beforeSetStats = new Map(relicBonuses(equipmentWith(current)).stats), afterSetStats = new Map(relicBonuses(equipmentWith(item)).stats);
  for (const stat of new Set([...beforeSetStats.keys(), ...afterSetStats.keys()])) {
    const delta = (Number(afterSetStats.get(stat)) || 0) - (Number(beforeSetStats.get(stat)) || 0);
    if (Math.abs(delta) > 0.001) changes.set(`$covenant:${stat}`, (changes.get(`$covenant:${stat}`) || 0) + delta);
  }
  const trees = CLASSES[character.classId]?.trees || null;
  const signedLabel = (stat, value) => {
    const sign = value > 0 ? '+' : '-';
    if (stat === '$armor') return `${sign}${fmtInt(Math.abs(value))} Armor`;
    if (stat === '$damage-0') return `${sign}${shown(Math.abs(value))} Minimum Weapon Damage`;
    if (stat === '$damage-1') return `${sign}${shown(Math.abs(value))} Maximum Weapon Damage`;
    if (stat.startsWith('$covenant:')) return `${sign}${label(stat.slice(10), Math.abs(value), trees)} Covenant set bonus`;
    return `${sign}${label(stat, Math.abs(value), trees).replace(/^\+\s*/, '')}`;
  };
  const statLines = [...changes].filter(([, value]) => Math.abs(value) > 0.001).map(([stat, value]) => `<div class="tt-stat-change ${value > 0 ? 'tt-stat-up' : 'tt-stat-down'}">${escapeHtml(signedLabel(stat, value))}</div>`).join('');
  const slotName = choice.slot.startsWith('ring') ? `Ring ${choice.slot.slice(4)}` : choice.slot.startsWith('trinket') ? `Trinket ${choice.slot.slice(-1)}` : SLOT_NAMES[choice.slot] || choice.slot;
  const delta = `${choice.delta >= 0 ? '+' : ''}${choice.delta.toFixed(4)}`;
  const changeBand = equipmentChangeBand(choice.delta, choice.currentScore);
  const heading = current ? `Best replacement: ${slotName}` : `Fill empty ${slotName} slot`;
  const metrics = current ? equipmentComparisonMetrics(current, item) : '';
  const currentDescription = current ? `<b>Replace ${escapeHtml(itemName(current))}</b>` : `<div class="dim">${escapeHtml(slotName)} is empty.</div>`;
  const statSection = `<div class="tt-sep"></div><b>Net item stat changes</b>${statLines || '<div class="dim">No numerical changes.</div>'}`;
  return `<div class="tt-compare-heading">${heading}</div><section class="tt-compare-item">${currentDescription}${metrics}<div class="tt-loadout-change">Estimated whole-loadout change: <span class="tt-loadout-${changeBand}">${delta}</span></div>${statSection}${effectLines ? `<div class="tt-sep"></div><b>Special effect changes</b>${effectLines}` : ''}</section>`;
}

/** Covenant set list and bonuses, Glyphword lines and power (data/relics.js). */
function relicLines(item, trees) {
  let h = '';
  const pl = powerLevel(item.ilvl, 5);
  if (item.relic === 'cov') {
    const C = COVENANT_BY_ID[item.cset];
    if (!C) return '';
    const eq = G.char ? G.char.equip : {};
    const worn = new Set(Object.values(eq).filter((x) => x && x.relic === 'cov').map((x) => x.rid));
    const w = wornSets(eq)[C.id] || { n: 0, ilvl: item.ilvl };
    const col = itemColor(item);
    h += `<div class="tt-sep"></div><div style="color:${col};font-family:var(--font-head)">${escapeHtml(C.name)} (${w.n}/${C.pieces.length})</div>`;
    for (const p of C.pieces) h += worn.has(p.id) ? `<div style="color:${col}">✔ ${escapeHtml(p.name)}</div>` : `<div class="dim">✗ ${escapeHtml(p.name)}</div>`;
    h += '<div class="tt-sep"></div>';
    const lvl = w.n ? w.ilvl : item.ilvl;
    C.bonus.forEach(([s, k], i) => { const on = w.n >= i + 2; h += `<div style="color:${on ? col : '#7a7060'}">(${i + 2}) ${escapeHtml(label(s, lineValue(s, lvl, k * TUNE.set), trees))}</div>`; });
    const P = POWERS[C.power];
    h += `<div style="color:${w.n >= 5 ? col : '#7a7060'}">(5) <b>${P.name}:</b> ${escapeHtml(powerText(P, powerLevel(lvl, 3)))}</div>`;
    h += '<div class="dim" style="font-size:12px">Set bonuses follow the lowest item level among the pieces you wear.</div>';
  } else {
    const gw = glyphOf(item);
    if (!gw) return '';
    const col = RELIC_COLORS.glyph;
    h += `<div class="tt-sep"></div><div style="color:${col};font-family:var(--font-head)">Glyphword: ${escapeHtml(gw.name)}</div>`;
    for (const s of gw.lines) h += `<div class="tt-line" style="color:${col}">${escapeHtml(label(s, lineValue(s, item.ilvl, gw.k * TUNE.glyph), trees))}</div>`;
    for (const [s, v] of gw.extra || []) h += `<div class="tt-line" style="color:${col}">${escapeHtml(label(s, v, trees))}</div>`;
    if (gw.power) { const P = POWERS[gw.power]; h += `<div class="tt-leg" style="color:${col}"><b>${P.name}:</b> ${escapeHtml(powerText(P, pl))}</div>`; }
  }
  return h;
}
