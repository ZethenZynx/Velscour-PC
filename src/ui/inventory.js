// Split Inventory (Backpack) + Character & Stats sheet.
import { G, saveSettings } from '../state.js';
import { el, fmtInt, fmtDmg, escapeHtml } from '../core/util.js';
import { shownWeapon, heroDmgLevel, MAX_LEVEL } from '../data/depth.js';
import { sfx } from '../core/audio.js';
import { UI, draggable, droppable } from './ui.js';
import { itemCell, itemTooltip, itemGearTip, rarityClass } from './itemui.js';
import {
  SLOTS, EQUIPMENT_SLOT_GRID, SLOT_NAMES, VANITY_SLOTS, shownEquip, itemName, itemColor, GEMS, gemName,
  itemVendorSellPrice, fitsSlot, slotFor, unsocketCost, makeGem, canWearVanity, itemBaseDisplayName,
  itemReqStat, charEffectiveStat, canEquipItem, armsReason, BASE_REQ_STAT, STAT_NAMES, equipmentTierOf,
  equipmentClassIds, itemArmor, newUid, socketCapacityOf, LEGENDARY, legendaryDesc, augTarget, powerLevel, RING_SLOTS,
} from '../data/items.js';
import { AUGMENTS, describeAugment } from '../data/rings.js';
import { buildEquipmentStatReport } from '../game/statbreakdown.mjs';
import { CLASSES, ATTRS } from '../data/classes.js';
import { allocateAttrs } from '../game/attrs.js';
import { xpToNext, CRIT_OVER, addToBag } from '../game/player.js';
import { GroundItem } from '../game/loot.js';
import { classSprite } from '../core/assets.js';
import { heroPortrait, heroLook } from '../core/gearart.js';
import { heldPortraitArgs } from '../gfx/heldart.js';
import { tabRow, sheetButtons, useSheet, unloadTab } from './sheets.js';
import { openBannerCustomizer } from './bannercustomizer.js';
import { glyphOf, COVENANT_BY_ID, POWERS, powerText } from '../data/relics.js';
import { noteFind, openTabs } from '../game/reliquary.js';
import { marksTotal, marksFree, capXp } from '../game/marks.js';
import { heresyRankOf } from '../game/heresies.js';
import { sparkle } from '../gfx/vfx.js';
import { bagRows, nextRowCost, buyBagRow, BAG_MAX_ROWS, gemBagRows, nextGemBagRowCost, canBuyGemBagRow, buyGemBagRow, GEM_BAG_MAX_ROWS } from '../data/bag.js';
import { Stash } from './stash.js';
import { Reliquary } from './reliquary.js';
import { keepSocket, keepUpgrade } from '../game/keep.js';
import { DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES, EQUIPMENT_RECOMMENDATION_CATEGORIES, EQUIPMENT_UPGRADE_EPSILON, inventoryEquipmentRecommendations, invalidateEquipmentRecommendations, bestEquipmentReplacement } from '../game/equipment-recommendations.js';
import { recordLegacyEvent, recordLegacyEquipmentState } from '../game/legacy.mjs';
import { potionStockSummary } from '../game/potionpurchase.js';

export const INVENTORY_SORT_MODES = Object.freeze([
  Object.freeze({ id: 'tier', label: 'By Tier' }),
  Object.freeze({ id: 'type', label: 'By Item Type' }),
  Object.freeze({ id: 'itemLevel', label: 'By Item Level' }),
  Object.freeze({ id: 'class', label: 'By Class Relevance' }),
  Object.freeze({ id: 'set', label: 'By Set' }),
  Object.freeze({ id: 'value', label: 'By Value' }),
]);
const INVENTORY_SORT_MODE_IDS = new Set(INVENTORY_SORT_MODES.map(({ id }) => id));
export function normalizeInventorySortMode(mode) { return INVENTORY_SORT_MODE_IDS.has(mode) ? mode : 'tier'; }
export function nextInventorySortMode(mode) {
  const index = INVENTORY_SORT_MODES.findIndex(({ id }) => id === normalizeInventorySortMode(mode));
  return INVENTORY_SORT_MODES[(index + 1) % INVENTORY_SORT_MODES.length].id;
}
export const DOLL = { shoulders:[1,1], head:[2,1], necklace:[4,1], weapon:[1,2], body:[2,2], offhand:[3,2], ring1:[4,2], bracers:[1,3], belt:[2,3], cloak:[3,3], ring2:[4,3], hands:[1,4], legs:[2,4], trinket1:[3,4], ring3:[4,4], classRelic:[1,5], feet:[2,5], trinket2:[3,5], ring4:[4,5] };
let activeEquipmentRecommendations = new Map();

export function getItem(ref) {
  const c = G.char;
  if (!ref || !c) return null;
  if (ref.where === 'bag') return c.bag[ref.idx];
  if (ref.where === 'gemBag') return c.gemBag ? c.gemBag[ref.idx] : null;
  if (ref.where === 'equip') return c.equip[ref.slot];
  if (ref.where === 'vanity') return (c.vanity || {})[ref.slot];
  if (ref.where === 'tab') return (c.tabs || [])[ref.idx];
  return null;
}

export function changed() {
  const equipped=Object.values(G.char?.equip||{}).filter((item)=>item?.type==='gear');
  if (equipped.length) {
    const tiers=equipped.map(equipmentTierOf), highest=Math.max(...tiers);
    recordLegacyEvent('tierEquip',{tier:highest});
  }
  recordLegacyEquipmentState(G.char);
  invalidateEquipmentRecommendations();
  if (G.player) G.player.recompute();
  UI.refresh();
  if (G.game) G.game.autosave();
}

/** Claim one character-bound item from protected migration recovery storage. */
export function recoverEquipmentItem(index) {
  const c = G.char, item = c?.equipmentRecovery?.[index];
  if (!item) return false;
  const free = c.bag.findIndex((entry) => !entry);
  if (free >= 0) c.bag[free] = item;
  else (c.stash ||= []).push(item);
  c.equipmentRecovery.splice(index, 1);
  if (c.equipmentMigrationSummary) c.equipmentMigrationSummary.recoveryItems = c.equipmentRecovery.length;
  UI.log(`${escapeHtml(itemName(item))} was moved from Equipment Recovery to your ${free >= 0 ? 'Inventory' : 'Storage Chest'}.`, '#ffd860');
  changed();
  return true;
}

function openEquipmentRecovery() {
  const c = G.char, items = c?.equipmentRecovery || [];
  if (!items.length) return;
  UI.dialog({
    title: 'Equipment Recovery',
    html: '<p>These character-bound items were preserved during equipment migration. Choose an item to move it into your Inventory, or into your Storage Chest if the backpack is full.</p>',
    buttons: [...items.map((item, index) => ({ label: item?.type === 'gear' ? itemName(item) : item?.name || 'Recovered item', fn: () => recoverEquipmentItem(index) })), { label: 'Close' }],
  });
}

export function equipFromBag(idx, slot) {
  const c = G.char, it = c.bag[idx];
  if (!it || it.type !== 'gear') return false;
  if (it.locked) { UI.log('That item is locked. Unlock it first before equipping it.', '#ffd860'); sfx('error'); return false; }
  if (it.unid) { UI.log('Identify it first (buy it from the Gambler).', '#ff8080'); return false; }
  if ((it.req || 1) > c.level) { UI.log(`Requires level ${it.req}.`, '#ff8080'); sfx('error'); return false; }
  let to = slot && fitsSlot(it, slot, c.classId) ? slot : null;
  if (!to) {
    const replacement = bestEquipmentReplacement(c, it);
    if (!replacement) return false;
    if (replacement.delta <= EQUIPMENT_UPGRADE_EPSILON) {
      UI.log('This item does not meaningfully improve your equipped loadout. Drag it onto an equipment slot to equip it manually.', '#c8b89c');
      return false;
    }
    to = replacement.slot;
  }
  if (!to) return false;
  const weaponReason = armsReason(c.classId, it, to);
  if (weaponReason) { UI.log(weaponReason, '#ff8080'); sfx('error'); return false; }
  const reqStat = itemReqStat(it);
  if (reqStat) {
    const cur = charEffectiveStat(c, reqStat.stat, to);
    if (cur < reqStat.val) {
      UI.log(`Requires ${reqStat.val} ${STAT_NAMES[reqStat.stat]} (you have ${cur}).`, '#ff8080');
      sfx('error');
      return false;
    }
  }
  const old = c.equip[to];
  c.equip[to] = it;
  c.bag[idx] = old || null;
  sfx('pickup');
  UI.selected = { where: 'equip', slot: to };
  changed();
  return true;
}

export function unequip(slot, toIdx) {
  const c = G.char, it = c.equip[slot];
  if (!it) return false;
  let i = toIdx ?? c.bag.findIndex((b) => !b);
  if (i < 0 || (toIdx !== undefined && c.bag[toIdx])) {
    const other = toIdx !== undefined ? c.bag[toIdx] : null;
    if (fitsSlot(other, slot, c.classId) && canEquipItem(c, other, slot)) { c.bag[toIdx] = it; c.equip[slot] = other; changed(); return true; }
    if (i < 0) { UI.log('Inventory full.', '#ff8080'); sfx('error'); return false; }
    i = c.bag.findIndex((b) => !b);
  }
  c.bag[i] = it;
  c.equip[slot] = null;
  UI.selected = { where: 'bag', idx: i };
  changed();
  return true;
}

/** Wear a head, body, weapon, or off-hand piece from the bag as a look only: the hero shows it over his real gear, which keeps the stats. */
export function wearLook(idx, targetSlot = null) {
  const c = G.char, it = c.bag[idx];
  if (!it || it.type !== 'gear') { sfx('error'); return false; }
  let slot = targetSlot;
  if (!slot) {
    if (it.slot === 'head') slot = 'head';
    else if (it.slot === 'body') slot = 'body';
    else if (it.slot === 'weapon') {
      const mainCheck = canWearVanity(c, it, 'weapon');
      const offCheck = canWearVanity(c, it, 'offhand');
      if (mainCheck.ok) slot = 'weapon';
      else if (offCheck.ok) slot = 'offhand';
      else slot = 'weapon';
    } else if (it.slot === 'offhand') {
      slot = 'offhand';
    }
  }
  if (!slot || !VANITY_SLOTS.includes(slot)) { sfx('error'); return false; }
  const check = canWearVanity(c, it, slot);
  if (!check.ok) {
    UI.log(check.reason, '#ff8080');
    sfx('error');
    return false;
  }
  c.vanity = c.vanity || { head: null, body: null, weapon: null, offhand: null };
  const old = c.vanity[slot];
  c.vanity[slot] = it;
  c.bag[idx] = old || null;
  sfx('pickup');
  const slotName = slot === 'head' ? 'helmet' : slot === 'body' ? 'armor' : slot === 'weapon' ? 'weapon' : 'off-hand';
  UI.log(`<b style="color:${itemColor(it)}">${escapeHtml(itemName(it))}</b> is now your ${slotName}'s look. Your worn gear keeps the stats.`, '#d8c8ff');
  UI.selected = { where: 'vanity', slot };
  changed();
  return true;
}

export function takeOffLook(slot, toIdx) {
  const c = G.char, it = c.vanity && c.vanity[slot];
  if (!it) return false;
  const other = toIdx !== undefined ? c.bag[toIdx] : null;
  if (other) { // dropped on a bag item: swap when it is a valid look for this slot, else the first free cell
    if (other.type === 'gear' && canWearVanity(c, other, slot).ok) {
      c.bag[toIdx] = it;
      c.vanity[slot] = other;
      changed();
      return true;
    }
    toIdx = undefined;
  }
  const i = toIdx ?? c.bag.findIndex((b) => !b);
  if (i < 0) { UI.log('Inventory full.', '#ff8080'); sfx('error'); return false; }
  c.bag[i] = it;
  c.vanity[slot] = null;
  UI.selected = { where: 'bag', idx: i };
  changed();
  return true;
}
export function socketGem(gemIdx, target, fromWhere = null) {
  const c = G.char;
  const container = fromWhere === 'gemBag' ? c.gemBag : fromWhere === 'bag' ? c.bag : (c.gemBag && c.gemBag[gemIdx] ? c.gemBag : c.bag);
  const gem = container ? container[gemIdx] : null;
  const it = getItem(target);
  if (!gem || gem.type !== 'gem' || !it || it.type !== 'gear') return false;
  if ((Number(it.sockets) || 0) > socketCapacityOf(it)) { UI.log('This item exceeds its current socket capacity and must be updated before socketing.', '#ff8080'); sfx('error'); return false; }
  if (it.gems.length >= it.sockets) { UI.log(it.sockets ? 'No free sockets. Visit the Jeweler to add more.' : 'This item has no sockets. The Jeweler can add some.', '#ff8080'); sfx('error'); return false; }
  const was = glyphOf(it);
  it.gems.push({ gem: gem.gem, tier: gem.tier });
  keepSocket();
  if ((gem.count || 1) > 1) gem.count--; else container[gemIdx] = null;
  UI.log(`Socketed <span style="color:${itemColor(gem)}">${gemName(gem.gem, gem.tier)}</span> into ${escapeHtml(itemName(it))}.`);
  const gw = glyphOf(it);
  if (gw && !was) {
    UI.log(`The Sigils flare: <b style="color:${itemColor(it)}">${escapeHtml(gw.name)}</b> is written!`, '#f2e2b0');
    if (G.player) { sparkle(G.player.x, G.player.y, 40, '#f2e2b0', 18, 0.6); G.player.recompute(); }
    noteFind(it);
    sfx('levelup');
  } else sfx('gold');
  changed();
  return true;
}
export function dropFromBag(idx, where = 'bag') {
  const c = G.char, container = where === 'gemBag' && c.gemBag ? c.gemBag : c.bag;
  const it = container[idx], p = G.player;
  if (!it || !G.world) return false;
  if (it.locked) { UI.log('That item is locked. Unlock it first (its panel in the inventory).', '#ffd860'); sfx('error'); return false; }
  container[idx] = null;
  const g = new GroundItem(p.x, p.y, it.type === 'potion' ? 'potion' : 'item', { item: it });
  g.t = -1.5; g.dropped = true; // not picked straight back up (auto-pickup leaves it alone: a click still takes it)
  G.world.addLoot(g);
  UI.selected = null;
  changed();
  return true;
}

export function isGemItem(it) {
  return !!(it && it.type === 'gem');
}

function handleDropOnBag(idx, data) {
  const c = G.char;
  if (data.type === 'shop') return G.ui.vendor && G.ui.vendor.buy(data, idx);
  if (data.type === 'stash') return G.ui.stash && G.ui.stash.take(data.idx);
  if (data.type === 'jewelbox') return G.ui.jewelBox && G.ui.jewelBox.take(data.idx);
  if (data.type === 'vault') return G.ui.reliquary && G.ui.reliquary.take(data.idx, data.tab);
  if (data.type !== 'item') return false;
  if (data.where === 'gemBag') {
    const a = c.gemBag ? c.gemBag[data.idx] : null;
    const b = c.bag[idx];
    if (a && a.type === 'gem' && b && b.type === 'gear') {
      return socketGem(data.idx, { where: 'bag', idx }, 'gemBag');
    }
    UI.log('Gems and runes belong in the Gem Bag.', '#ff8080');
    sfx('error');
    return false;
  }
  if (data.where === 'bag') {
    if (data.idx === idx) return false;
    const a = c.bag[data.idx], b = c.bag[idx];
    if (a && a.type === 'gem' && b && b.type === 'gear') return socketGem(data.idx, { where: 'bag', idx }, 'bag');
    if (a && b && a.type === 'gem' && b.type === 'gem' && a.gem === b.gem && a.tier === b.tier) { b.count = (b.count || 1) + (a.count || 1); c.bag[data.idx] = null; changed(); return true; }
    c.bag[data.idx] = b; c.bag[idx] = a;
    UI.selected = { where: 'bag', idx };
    changed();
    return true;
  }
  if (data.where === 'equip') return unequip(data.slot, idx);
  if (data.where === 'vanity') return takeOffLook(data.slot, idx);
  if (data.where === 'tab') return unloadTab(data.idx, idx);
  return false;
}

function handleDropOnGemBag(idx, data) {
  const c = G.char;
  if (!Array.isArray(c.gemBag)) c.gemBag = Array(30).fill(null);
  if (data.type === 'shop') return G.ui.vendor && G.ui.vendor.buy(data);
  if (data.type === 'stash') return G.ui.stash && G.ui.stash.take(data.idx);
  if (data.type === 'jewelbox') return G.ui.jewelBox && G.ui.jewelBox.take(data.idx);
  if (data.type === 'vault') return G.ui.reliquary && G.ui.reliquary.take(data.idx, data.tab);
  if (data.type !== 'item') return false;
  if (data.where === 'bag') {
    const a = c.bag[data.idx];
    if (!isGemItem(a)) {
      UI.log('Only gems and runes can be placed in the Gem Bag.', '#ff8080');
      sfx('error');
      return false;
    }
    const b = c.gemBag[idx];
    if (b && b.gem === a.gem && b.tier === a.tier) {
      b.count = (b.count || 1) + (a.count || 1);
      c.bag[data.idx] = null;
    } else {
      c.gemBag[idx] = a;
      c.bag[data.idx] = b;
    }
    UI.selected = { where: 'gemBag', idx };
    changed();
    return true;
  }
  if (data.where === 'gemBag') {
    if (data.idx === idx) return false;
    const a = c.gemBag[data.idx], b = c.gemBag[idx];
    if (a && b && a.type === 'gem' && b.type === 'gem' && a.gem === b.gem && a.tier === b.tier) {
      b.count = (b.count || 1) + (a.count || 1);
      c.gemBag[data.idx] = null;
    } else {
      c.gemBag[data.idx] = b;
      c.gemBag[idx] = a;
    }
    UI.selected = { where: 'gemBag', idx };
    changed();
    return true;
  }
  return false;
}

function handleDropOnEquip(slot, data) {
  const c = G.char;
  if (data.type !== 'item') return false;
  if (data.where === 'equip') {
    const from = data.slot;
    if (!from || from === slot) return false;
    const moving = c.equip[from], target = c.equip[slot];
    if ((RING_SLOTS.includes(from) || RING_SLOTS.includes(slot)) && (moving?.locked || target?.locked)) {
      UI.log('Unlock the protected ring before moving or replacing it.', '#ffd860');
      sfx('error');
      return false;
    }
    if (!fitsSlot(moving, slot, c.classId) || (target && !fitsSlot(target, from, c.classId))) {
      const reason = armsReason(c.classId, moving, slot) || (target && armsReason(c.classId, target, from));
      if (reason) UI.log(reason, '#ff8080');
      sfx('error');
      return false;
    }
    if (!canEquipItem(c, moving, slot) || (target && !canEquipItem(c, target, from))) {
      UI.log('The items do not meet the requirements for those slots.', '#ff8080');
      sfx('error');
      return false;
    }
    c.equip[slot] = moving;
    c.equip[from] = target || null;
    UI.selected = { where: 'equip', slot };
    sfx('pickup');
    changed();
    return true;
  }
  if (data.where === 'gemBag') {
    const it = c.gemBag ? c.gemBag[data.idx] : null;
    if (it && it.type === 'gem') return c.equip[slot] ? socketGem(data.idx, { where: 'equip', slot }, 'gemBag') : false;
    return false;
  }
  if (data.where !== 'bag') return false;
  const it = c.bag[data.idx];
  if (!it) return false;
  if (it.type === 'gem') return c.equip[slot] ? socketGem(data.idx, { where: 'equip', slot }, 'bag') : false;
  if (!fitsSlot(it, slot, c.classId)) { UI.log(armsReason(c.classId, it, slot) || 'That item cannot be equipped in this slot.', '#ff8080'); sfx('error'); return false; }
  return equipFromBag(data.idx, slot);
}

function selectSlotEl(d, ref) {
  UI.selected = ref;
  sfx('ui');
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.bag .bslot.sel, .paperdoll .eslot.sel, .vanity-grid .vslot.sel').forEach((s) => s.classList.remove('sel'));
  }
  if (ref && d) d.classList.add('sel');
  if (G.ui.vendor && G.ui.vendor.active && ['upgrade', 'enchant', 'socket'].includes(G.ui.vendor.active)) {
    UI.refresh();
  }
}

function bagSlot(idx) {
  const c = G.char, it = c.bag[idx];
  const d = el('div', 'bslot ' + rarityClass(it));
  d.dataset.bagIndex = String(idx);
  const recommendation = activeEquipmentRecommendations.get(idx);
  if (recommendation) d.classList.add('equipment-recommendation', `equipment-recommendation-${recommendation.type}`);
  const sel = UI.selected;
  if (sel && sel.where === 'bag' && sel.idx === idx) d.classList.add('sel');
  if (it) d.appendChild(itemCell(it));
  draggable(d, {
    key: 'bag:' + idx,
    data: () => (c.bag[idx] ? { type: 'item', where: 'bag', idx } : null),
    icon: () => d.querySelector('img') && d.querySelector('img').src,
    onClick: () => selectSlotEl(d, c.bag[idx] ? { where: 'bag', idx } : null),
    onDouble: () => quickUse(idx, 'bag'),
    onRight: () => quickUse(idx, 'bag'),
    onDropWorld: (data) => (data.where === 'bag' ? dropFromBag(data.idx, 'bag') : false),
  });
  droppable(d, (data) => handleDropOnBag(idx, data), (data) => data.type === 'item' || data.type === 'shop' || data.type === 'stash' || data.type === 'vault' || data.type === 'jewelbox');
  if (it) UI.tip(d, () => bagTip(idx), { key: 'bag:' + idx, identity: () => c.bag[idx] || null });
  return d;
}

function captureRecommendationFades(body) {
  if (!body || typeof document === 'undefined' || !body.querySelectorAll || !body.getBoundingClientRect) return [];
  const bodyRect = body.getBoundingClientRect();
  return [...body.querySelectorAll('.bslot.equipment-recommendation')].map((slot) => {
    const index = Number(slot.dataset.bagIndex), type = ['green', 'yellow', 'orange', 'blue', 'purple', 'red'].find((name) => slot.classList.contains(`equipment-recommendation-${name}`));
    if (!Number.isInteger(index) || !type) return null;
    const rect = slot.getBoundingClientRect();
    return { index, item: G.char?.bag?.[index], type, left: rect.left - bodyRect.left + body.scrollLeft, top: rect.top - bodyRect.top + body.scrollTop, width: rect.width, height: rect.height };
  }).filter(Boolean);
}

function appendRecommendationFades(body, previous) {
  if (!previous.length || !body || typeof document === 'undefined') return;
  for (const old of previous) {
    const current = activeEquipmentRecommendations.get(old.index);
    if (current?.type === old.type && G.char?.bag?.[old.index] === old.item) continue;
    const fade = document.createElement('div');
    fade.className = `equipment-recommendation-fade equipment-recommendation-${old.type}`;
    fade.setAttribute('aria-hidden', 'true');
    Object.assign(fade.style, { left: `${old.left}px`, top: `${old.top}px`, width: `${old.width}px`, height: `${old.height}px` });
    fade.addEventListener('animationend', () => fade.remove(), { once: true });
    body.appendChild(fade);
  }
}

function bagTip(idx) {
  const c = G.char, it = c.bag[idx];
  if (!it) return '';
  const acts = getBagActions(idx);
  const recommendation = activeEquipmentRecommendations.get(idx);
  const recommendationHint = recommendation
    ? `<span class="equipment-recommendation-tooltip equipment-recommendation-tooltip-${recommendation.type}">${escapeHtml(recommendation.reason)}</span>`
    : '';
  const normalHint = G.ui.vendor && G.ui.vendor.active
    ? 'Right-click or double-tap to sell'
    : G.ui.jewelBox && G.ui.jewelBox.active
      ? (it.type === 'gem' ? 'Right-click or double-tap to store in Jewel Box' : '')
      : G.ui.stash && G.ui.stash.active
        ? 'Right-click or double-tap to store'
        : G.ui.reliquary && G.ui.reliquary.active
          ? 'Right-click or double-tap to store in Reliquary'
          : it.type === 'gear'
            ? 'Right-click or double-tap to equip'
            : it.type === 'gem'
              ? 'Drag onto gear to socket'
              : it.type === 'banner_kit'
                ? 'Right-click or double-tap to customize banner'
                : it.type === 'sheet'
                  ? (it.inked && c.classId === 'bard' ? 'Right-click to load into a Tab' : it.inked ? 'Right-click to read' : 'Right-click to write on it')
                  : '';
  return {
    ...itemGearTip(it, {
      price: G.ui.vendor && G.ui.vendor.active ? itemVendorSellPrice(it, { sellBonusPct:G.player?.st?.markSell, buyDiscountPct:G.player?.st?.markDiscount }) : 0,
      priceLabel: 'Sells for',
      hint: [normalHint, recommendationHint].filter(Boolean).join('<br>'),
      actions: acts,
    }),
    actions: acts,
  };
}

function gemBagSlot(idx) {
  const c = G.char, it = c.gemBag ? c.gemBag[idx] : null;
  const d = el('div', 'bslot gem-slot ' + rarityClass(it));
  const sel = UI.selected;
  if (sel && sel.where === 'gemBag' && sel.idx === idx) d.classList.add('sel');
  if (it) d.appendChild(itemCell(it));
  draggable(d, {
    key: 'gemBag:' + idx,
    data: () => (c.gemBag && c.gemBag[idx] ? { type: 'item', where: 'gemBag', idx } : null),
    icon: () => d.querySelector('img') && d.querySelector('img').src,
    onClick: () => selectSlotEl(d, c.gemBag && c.gemBag[idx] ? { where: 'gemBag', idx } : null),
    onDouble: () => quickUse(idx, 'gemBag'),
    onRight: () => quickUse(idx, 'gemBag'),
    onDropWorld: (data) => (data.where === 'gemBag' ? dropFromBag(data.idx, 'gemBag') : false),
  });
  droppable(d, (data) => handleDropOnGemBag(idx, data), (data) => data.type === 'item' || data.type === 'shop' || data.type === 'stash' || data.type === 'vault' || data.type === 'jewelbox');
  if (it) UI.tip(d, () => gemBagTip(idx), { key: 'gemBag:' + idx, identity: () => c.gemBag?.[idx] || null });
  return d;
}

function gemBagTip(idx) {
  const c = G.char, it = c.gemBag && c.gemBag[idx];
  if (!it) return '';
  const acts = getGemBagActions(idx);
  return {
    html: itemTooltip(it, {
      price: G.ui.vendor && G.ui.vendor.active ? itemVendorSellPrice(it, { sellBonusPct:G.player?.st?.markSell, buyDiscountPct:G.player?.st?.markDiscount }) : 0,
      priceLabel: 'Sells for',
      hint: G.ui.vendor && G.ui.vendor.active ? 'Right-click or double-tap to sell' : G.ui.jewelBox && G.ui.jewelBox.active ? 'Right-click or double-tap to store in Jewel Box' : G.ui.stash && G.ui.stash.active ? 'Right-click or double-tap to store' : 'Drag onto gear to socket',
      actions: acts,
    }),
    actions: acts,
  };
}

function equipTip(slot) {
  const c = G.char, it = c.equip[slot];
  if (!it) return '';
  const acts = getEquipActions(slot);
  return {
    html: itemTooltip(it, {
      hint: 'Right-click or double-tap to unequip',
      actions: acts,
    }),
    actions: acts,
  };
}

const LOOK_NAMES = {
  head: 'Helmet Look',
  body: 'Armor Look',
  weapon: 'Weapon Look',
  offhand: 'Off-hand Look',
};
const LOOK_LABELS = {
  head: 'Helm',
  body: 'Armor',
  weapon: 'Weapon',
  offhand: 'Off-hand',
};

function vanityTip(slot) {
  const c = G.char, it = c.vanity && c.vanity[slot];
  if (!it) {
    let what = 'piece of gear';
    if (slot === 'head') what = 'helmet';
    else if (slot === 'body') what = 'body armor';
    else if (slot === 'weapon') {
      const eqW = c.equip?.weapon;
      what = eqW ? `${itemBaseDisplayName(eqW)} (${eqW.baseName || eqW.base})` : 'weapon (matches equipped weapon type)';
    } else if (slot === 'offhand') {
      const eqO = c.equip?.offhand;
      what = eqO ? `${itemBaseDisplayName(eqO)} (${eqO.baseName || eqO.base})` : 'off-hand item (matches equipped off-hand type)';
    }
    return `<b>${LOOK_NAMES[slot]}</b><div class="dim">Drop a ${what} here to look like it. Your worn gear keeps giving its stats.</div>`;
  }
  const acts = getVanityActions(slot);
  const check = canWearVanity(c, it, slot);
  let hint = 'A look only: no stats. Right-click or double-tap to take off';
  if (!check.ok) {
    hint = `<span style="color:#ff8080">⚠️ Inactive: ${escapeHtml(check.reason)}</span><br>Right-click or double-tap to take off`;
  }
  return {
    html: itemTooltip(it, {
      hint,
      actions: acts,
    }),
    actions: acts,
  };
}

function quickUse(idx, where = 'bag') {
  const c = G.char, container = where === 'gemBag' && c.gemBag ? c.gemBag : c.bag;
  const it = container[idx];
  if (!it) return;
  if (G.ui.vendor && G.ui.vendor.active) { G.ui.vendor.sell({ where, idx }); return; }
  if (G.ui.jewelBox && G.ui.jewelBox.active) {
    if (it.type === 'gem') { G.ui.jewelBox.store(idx, where); return; }
    UI.log('Only gems and runes can be stored in the Jewel Box.', '#ff8080');
    sfx('error');
    return;
  }
  if (G.ui.stash && G.ui.stash.active) { G.ui.stash.store(idx, where); return; }
  if (G.ui.reliquary && G.ui.reliquary.active) { G.ui.reliquary.store(idx, where); return; }
  if (it.type === 'gear') equipFromBag(idx);
  else if (it.type === 'sheet') useSheet(idx);
  else if (it.type === 'banner_kit') openBannerCustomizer({ bagIdx: idx });
  else if (it.type === 'gem') { UI.selected = { where, idx }; UI.log('Drag the gem onto a socketed item to insert it.'); UI.refresh(); }
}

const EMPTY_EQUIPMENT_SILHOUETTES = {
  shoulders: '<path d="M14 23l5-8 8-4 5 5 8-5 8 4 5 8-6 9-10-3-5 6-5-6-10 3z"/><path d="M19 17l7 5m15-5l-7 5"/>',
  bracers: '<path d="M20 10l-5 5 4 24 5 3 4-4-4-22z"/><path d="M17 18l10-2m-8 15l10-2"/>',
  belt: '<path d="M9 19h30v10H9z"/><path d="M20 16h9v16h-9z"/><circle cx="24.5" cy="24" r="2"/>',
  cloak: '<path d="M24 8l-8 5-7 23 15-5 15 5-7-23z"/><path d="M20 13l4 8 4-8m-4 8v10"/>',
  necklace: '<path d="M10 12q14 27 28 0"/><path d="M24 26l6 6-6 9-6-9z"/><circle cx="24" cy="32" r="2"/>',
  trinket1: '<circle cx="24" cy="25" r="14"/><circle cx="24" cy="25" r="9"/><path d="M24 17l2.5 6 6 2-6 2.5-2.5 6-2.5-6-6-2.5 6-2z"/>',
  trinket2: '<path d="M24 9l4 8 9 1-6.5 6.5 1.5 9L24 29l-8 4.5 1.5-9L11 18l9-1z"/><circle cx="24" cy="23" r="4"/>',
  classRelic: '<path d="M13 9h18l5 5v23H13z"/><path d="M18 18h13M18 23h13M18 28h9"/><path d="M31 9v6h5"/>',
};

function equipSlot(slot) {
  const c = G.char, it = c.equip[slot];
  const d = el('div', 'eslot ' + rarityClass(it));
  const [cx, cy] = DOLL[slot];
  d.style.gridColumn = cx; d.style.gridRow = cy;
  const sel = UI.selected;
  if (sel && sel.where === 'equip' && sel.slot === slot) d.classList.add('sel');
  if (it) d.appendChild(itemCell(it)); else {
    if (EMPTY_EQUIPMENT_SILHOUETTES[slot]) {
      const silhouette = el('span', 'equip-empty-silhouette');
      silhouette.setAttribute('aria-hidden', 'true');
      silhouette.innerHTML = `<svg viewBox="0 0 48 48" focusable="false" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${EMPTY_EQUIPMENT_SILHOUETTES[slot]}</g></svg>`;
      d.appendChild(silhouette);
    }
    d.appendChild(el('span', 'lbl', SLOT_NAMES[slot]));
  }
  draggable(d, {
    key: 'equip:' + slot,
    data: () => (c.equip[slot] ? { type: 'item', where: 'equip', slot } : null),
    icon: () => d.querySelector('img') && d.querySelector('img').src,
    onClick: () => selectSlotEl(d, c.equip[slot] ? { where: 'equip', slot } : null),
    onDouble: () => unequip(slot),
    onRight: () => (G.ui.vendor && G.ui.vendor.active ? selectSlotEl(d, { where: 'equip', slot }) : unequip(slot)),
  });
  droppable(
    d,
    (data) => handleDropOnEquip(slot, data),
    (data) => data.type === 'item' && (
      (data.where === 'equip' && data.slot !== slot && fitsSlot(c.equip[data.slot], slot, c.classId) &&
        (!c.equip[slot] || fitsSlot(c.equip[slot], data.slot, c.classId))) ||
      (data.where === 'gemBag' && G.char.gemBag && G.char.gemBag[data.idx] && G.char.gemBag[data.idx].type === 'gem') ||
      (data.where === 'bag' && G.char.bag[data.idx] && (fitsSlot(G.char.bag[data.idx], slot, c.classId) || G.char.bag[data.idx].type === 'gem'))
    )
  );
  if (it) UI.tip(d, () => equipTip(slot), { key: 'equip:' + slot, identity: () => c.equip[slot] || null });
  return d;
}

function vanitySlot(slot) {
  const c = G.char, it = c.vanity && c.vanity[slot];
  const d = el('div', 'eslot vslot ' + rarityClass(it));
  const sel = UI.selected;
  if (sel && sel.where === 'vanity' && sel.slot === slot) d.classList.add('sel');
  if (it) {
    d.appendChild(itemCell(it));
    const check = canWearVanity(c, it, slot);
    if (!check.ok) d.classList.add('inactive-look');
  } else {
    d.appendChild(el('span', 'lbl', LOOK_LABELS[slot]));
  }
  if (slot === 'head' && c.hideHelm) d.classList.add('hidden-look');
  draggable(d, {
    key: 'vanity:' + slot,
    data: () => (c.vanity && c.vanity[slot] ? { type: 'item', where: 'vanity', slot } : null),
    icon: () => d.querySelector('img') && d.querySelector('img').src,
    onClick: () => selectSlotEl(d, c.vanity && c.vanity[slot] ? { where: 'vanity', slot } : null),
    onDouble: () => takeOffLook(slot),
    onRight: () => takeOffLook(slot),
  });
  droppable(d, (data) => {
    if (data.type !== 'item' || data.where !== 'bag') return false;
    return wearLook(data.idx, slot);
  }, (data) => {
    if (data.type !== 'item' || data.where !== 'bag') return false;
    const item = G.char.bag[data.idx];
    return canWearVanity(G.char, item, slot).ok;
  });
  UI.tip(d, () => vanityTip(slot), { key: 'vanity:' + slot });
  return d;
}

/** The Appearance section under the paper doll: 2x2 grid of vanity slots + helmet toggle & info. */
function vanityRow() {
  const c = G.char, row = el('div', 'vanity-row');

  const grid = el('div', 'vanity-grid');
  for (const s of VANITY_SLOTS) {
    grid.appendChild(vanitySlot(s));
  }
  row.appendChild(grid);

  const side = el('div', 'vanity-side');
  const title = el('div', 'vanity-title', '<span>Appearance</span><span class="dim">Vanity Looks</span>');
  side.appendChild(title);

  const hide = el('button', 'btn small vanity-helm-btn', c.hideHelm ? 'Show helmet' : 'Hide helmet');
  hide.title = 'Show or hide the helmet on your hero (its stats still count)';
  hide.onclick = () => { c.hideHelm = !c.hideHelm; sfx('ui'); changed(); };
  side.appendChild(hide);

  const note = el('div', 'vanity-note', 'Cosmetic skins worn over gear');
  side.appendChild(note);

  row.appendChild(side);
  return row;
}

function removeGemsAction(c, it) {
  if (!it || it.type !== 'gear' || !it.gems || !it.gems.length) return null;
  const cost = unsocketCost(it);
  const gemList = c.gemBag || c.bag || [];
  const needed = new Set((it.gems || []).filter((g) => !gemList.some((b) => b && b.type === 'gem' && b.gem === g.gem && b.tier === g.tier)).map((g) => `${g.gem}:${g.tier}`)).size;
  const free = gemList.filter((b) => !b).length;
  if (c.gold < cost || free < needed) return null;
  return {
    label: `Remove gems (${fmtInt(cost)}g)`,
    fn: () => {
      if (c.gold < cost) return;
      c.gold -= cost;
      for (const gem of it.gems) addToBag(c, makeGem(gem.gem, gem.tier));
      it.gems = [];
      sfx('gold');
      changed();
    },
  };
}

function getBagActions(idx, where = 'bag') {
  const c = G.char, container = where === 'gemBag' && c.gemBag ? c.gemBag : c.bag;
  const it = container[idx];
  if (!it) return [];
  const acts = [];
  if (it.type === 'gear') {
    acts.push({ label: 'Equip', fn: () => equipFromBag(idx) });
    if (VANITY_SLOTS.includes(it.slot)) acts.push({ label: 'Wear as look', fn: () => wearLook(idx) });
  } else if (it.type === 'gem') {
    const targets = [...SLOTS.map((s) => ({ where: 'equip', slot: s })), ...c.bag.map((b, i) => ({ where: 'bag', idx: i }))].filter((r) => { const x = getItem(r); return x && x.type === 'gear' && x.sockets <= socketCapacityOf(x) && x.gems.length < x.sockets; });
    if (targets.length) acts.push({ label: `Socket (${targets.length})`, fn: () => pickSocketTarget(idx, targets, 'bag') });
    if (G.ui.jewelBox && G.ui.jewelBox.active) acts.push({ label: 'Store in Jewel Box', fn: () => G.ui.jewelBox.store(idx, 'bag') });
  } else if (it.type === 'banner_kit') {
    acts.push({ label: 'Customize Banner', fn: () => openBannerCustomizer({ bagIdx: idx }) });
  }
  if (it.type === 'sheet') {
    sheetButtons((lbl, fn, cls) => acts.push({ label: lbl, fn, cls }), { where: 'bag', idx }, it);
  }
  if (G.ui.vendor && G.ui.vendor.active) {
    acts.push({ label: `Sell (${fmtInt(itemVendorSellPrice(it, { sellBonusPct:G.player?.st?.markSell, buyDiscountPct:G.player?.st?.markDiscount }))}g)`, fn: () => G.ui.vendor.sell({ where: 'bag', idx }) });
  }
  if (G.ui.stash && G.ui.stash.active) {
    acts.push({ label: 'Store', fn: () => G.ui.stash.store(idx) });
  }
  if (G.ui.reliquary && G.ui.reliquary.active) {
    acts.push({ label: 'Store in Vault', fn: () => G.ui.reliquary.store(idx) });
  }
  if (it.type === 'gear') {
    acts.push({
      label: it.locked ? '🔓 Unlock' : '🔒 Lock',
      keepOpen: true,
      fn: () => {
        if (it.locked) delete it.locked; else it.locked = true;
        UI.log(it.locked ? `<b>${escapeHtml(itemName(it))}</b> locked.` : `<b>${escapeHtml(itemName(it))}</b> unlocked.`, '#ffd860');
        changed();
      },
    });
    const rg = removeGemsAction(c, it);
    if (rg) acts.push(rg);
  }
  acts.push({ label: 'Drop', fn: () => dropFromBag(idx), cls: 'small red' });
  return acts;
}

function getGemBagActions(idx) {
  const c = G.char, it = c.gemBag && c.gemBag[idx];
  if (!it) return [];
  const acts = [];
  const targets = [...SLOTS.map((s) => ({ where: 'equip', slot: s })), ...c.bag.map((b, i) => ({ where: 'bag', idx: i }))].filter((r) => { const x = getItem(r); return x && x.type === 'gear' && x.sockets <= socketCapacityOf(x) && x.gems.length < x.sockets; });
  if (targets.length) acts.push({ label: `Socket (${targets.length})`, fn: () => pickSocketTarget(idx, targets, 'gemBag') });
  if (G.ui.jewelBox && G.ui.jewelBox.active) acts.push({ label: 'Store in Jewel Box', fn: () => G.ui.jewelBox.store(idx, 'gemBag') });
  if (G.ui.vendor && G.ui.vendor.active) acts.push({ label: `Sell (${fmtInt(itemVendorSellPrice(it, { sellBonusPct:G.player?.st?.markSell, buyDiscountPct:G.player?.st?.markDiscount }))}g)`, fn: () => G.ui.vendor.sell({ where: 'gemBag', idx }) });
  if (G.ui.stash && G.ui.stash.active) acts.push({ label: 'Store', fn: () => G.ui.stash.store(idx, 'gemBag') });
  acts.push({
    label: it.locked ? '🔓 Unlock' : '🔒 Lock',
    keepOpen: true,
    fn: () => {
      if (it.locked) delete it.locked; else it.locked = true;
      changed();
    },
  });
  acts.push({ label: 'Drop', fn: () => dropFromBag(idx, 'gemBag'), cls: 'small red' });
  return acts;
}

function getEquipActions(slot) {
  const c = G.char, it = c.equip[slot];
  if (!it) return [];
  const acts = [{ label: 'Unequip', fn: () => unequip(slot) }];
  if (G.ui.vendor && G.ui.vendor.active) {
    acts.push({ label: 'Sell', fn: () => unequip(slot) });
  }
  acts.push({
    label: it.locked ? '🔓 Unlock' : '🔒 Lock',
    keepOpen: true,
    fn: () => {
      if (it.locked) delete it.locked; else it.locked = true;
      UI.log(it.locked ? `<b>${escapeHtml(itemName(it))}</b> locked.` : `<b>${escapeHtml(itemName(it))}</b> unlocked.`, '#ffd860');
      changed();
    },
  });
  const rg = removeGemsAction(c, it);
  if (rg) acts.push(rg);
  return acts;
}

function getVanityActions(slot) {
  const c = G.char, it = c.vanity && c.vanity[slot];
  if (!it) return [];
  return [{ label: 'Take off look', fn: () => takeOffLook(slot) }];
}

function pickSocketTarget(gemIdx, targets, fromWhere = 'bag') {
  const html = targets.map((r, i) => { const x = getItem(r); return `<button class="btn small" data-i="${i}" style="display:block;width:100%;margin:3px 0;color:${itemColor(x)}">${escapeHtml(itemName(x))} (${x.gems.length}/${x.sockets})</button>`; }).join('');
  const d = UI.dialog({ title: 'Socket into…', html: `<div style="max-height:50vh;overflow:auto">${html}</div>`, buttons: [{ label: 'Cancel' }] });
  d.box.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { d.close(); socketGem(gemIdx, targets[+b.dataset.i], fromWhere); }; });
}

function statsBlock() {
  const p = G.player, c = G.char, st = p.st, C = CLASSES[c.classId];
  const box = el('div', 'col character-card');
  const need = xpToNext(c.level), mk = capXp(c);   // at the cap: XP towards the next Infernal Mark
  box.appendChild(el('div', 'character-identity', `<span class="inv-eyebrow">Character</span><b>${escapeHtml(c.name)}</b><span>Level ${c.level} ${C.name}</span><small>${mk ? `Next shared Infernal Mark ${fmtInt(mk.xp)} / ${fmtInt(mk.need)} XP · ${fmtInt(mk.earned)} earned account-wide` : `XP ${fmtInt(c.xp)} / ${fmtInt(need)}`}</small>`));
  box.appendChild(el('div', 'inv-section-title', 'Attributes'));
  const attrs = el('div', '');
  for (const k of ['str', 'dex', 'vit', 'int']) {
    const row = el('div', 'attr-row');
    row.innerHTML = `<span title="${ATTRS[k].desc}">${ATTRS[k].name}${C.primary === k ? ' <span style="color:#ffd34a" title="Primary: +1% damage per point">★</span>' : ''}</span><b>${Math.round(st[k])}</b>`;
    if (c.statPoints > 0) {
      const plus = el('button', 'plus', '+');
      plus.title = 'Shift-click: +5 · Ctrl-click: every point';
      plus.onclick = (e) => { const n = Math.min(c.statPoints, e.ctrlKey || e.metaKey || e.altKey ? Infinity : e.shiftKey ? 5 : 1); c.attrs[k] += n; c.statPoints -= n; sfx('ui'); changed(); };
      row.appendChild(plus);
    }
    attrs.appendChild(row);
  }
  box.appendChild(attrs);
  if (c.statPoints > 0) {
    const r = el('div', 'row');
    r.appendChild(el('span', 'gold-text', `${c.statPoints} points`));
    const auto = el('button', 'btn small', 'Auto');
    auto.onclick = () => { autoAllocate(); sfx('ui'); };
    r.appendChild(auto);
    box.appendChild(r);
  }
  const spent = attrsSpent();
  if (spent > 0) {
    const rb = el('button', 'btn small', `Respec attributes (${fmtInt(attrRespecCost(c.level))} gold)`);
    rb.title = 'Refund every attribute point you spent: 25 gold x level squared';
    if (c.gold < attrRespecCost(c.level)) rb.style.opacity = '.45';
    rb.onclick = () => { sfx('ui'); attrRespecDialog(); };
    box.appendChild(rb);
  }
  const g = el('div', 'stats-grid stats-primary');
  const rows = [
    ['Life', `${fmtInt(p.hp)} / ${fmtInt(p.maxHp)}`], ['Mana', `${fmtInt(p.mana)} / ${fmtInt(p.maxMana)}`],
    ['Weapon Base', `${fmtDmg(shownWeapon(st.weapon[0], heroDmgLevel(c)))}–${fmtDmg(shownWeapon(st.weapon[1], heroDmgLevel(c)))}`, "The weapon's base damage before skills, attributes and bonuses: the Attack and DPS plaque shows what you deal"], ['Damage Bonus', `+${Math.round(st.dmgPct + st.primary)}%`],
    ['Armor', fmtInt(st.armor)], ['Crit', `${st.critChance.toFixed(1)}% / +${Math.round(st.critDmg)}%`],
    ['Attack Speed', `+${Math.round(st.atkSpeed)}%`], ['Cast Speed', `+${Math.round(st.castSpeed)}%`],
    ['Move Speed', `+${Math.round(st.moveSpeed)}%`], ['Fire Res', `${Math.min(75, st.res.fire)}%`],
    ['Cold Res', `${Math.min(75, st.res.cold)}%`], ['Lightning Res', `${Math.min(75, st.res.light)}%`],
    ['Poison Res', `${Math.min(75, st.res.poison)}%`], ['Life Steal', `${st.lifeSteal.toFixed(1)}%`],
    ['Block', `${Math.round(st.block)}%`], ['Life Regen', `${st.lifeRegen.toFixed(1)}/s`],
    ['Mana Regen', `${(st.manaRegen || 0).toFixed(1)}/s`],
    ['Magic Find', `+${Math.round(st.magicFind)}%`], ['Gold Find', `+${Math.round(st.goldFind)}%`],
  ];
  if (st.critOver) rows.push(['Crit past 75%', `+${st.critOver.toFixed(1)}% → +${Math.round(st.critOver * CRIT_OVER)}% crit dmg`]);
  if (st.thorns > 0) rows.push(['Thorns', fmtInt(st.thorns), 'Attackers take this much damage per blow (gear and buffs, times Fortitude)']);
  if (st.reduce) rows.push(['Damage Reduction', `${Math.round(st.reduce)}%`]);
  if (st.fortitude > 1) rows.push(['Fortitude', `+${Math.round((st.fortitude - 1) * 100)}% Life`]);
  if (p.marks && p.marks.vitality) rows.push(['Vitality (Marks)', `+${p.marks.vitality}% more Life`]);
  if (st.drops) rows.push(['Equipment Quantity (Marks)', `+${st.drops}%`]);
  if (st.extraProj) rows.push(['Extra Projectiles', '+' + Math.floor(st.extraProj)]);
  if (st.skillsAll) rows.push(['All Skills', '+' + Math.floor(st.skillsAll)]);
  if (marksTotal()) rows.push(['Infernal Marks', `${marksTotal()} (${marksFree()} free)`]);
  if (heresyRankOf(c)) rows.push(['Heresy rank', String(heresyRankOf(c))]);
  if (c.keys) rows.push(['Abyssal Keys', `${c.keys}`]);
  const primary = new Set(['Life', 'Mana', 'Weapon Base', 'Damage Bonus', 'Armor', 'Crit', 'Attack Speed', 'Cast Speed', 'Move Speed']);
  box.appendChild(el('div', 'inv-section-title', 'Combat'));
  for (const [k, v, tip] of rows.filter(([k]) => primary.has(k))) g.innerHTML += `<span class="dim"${tip ? ` title="${escapeHtml(tip)}"` : ''}>${k}</span><span class="v"${tip ? ` title="${escapeHtml(tip)}"` : ''}>${v}</span>`;
  box.appendChild(g);
  const more = el('details', 'character-more');
  more.innerHTML = '<summary>All character stats</summary>';
  const extra = el('div', 'stats-grid');
  for (const [k, v, tip] of rows.filter(([k]) => !primary.has(k))) extra.innerHTML += `<span class="dim"${tip ? ` title="${escapeHtml(tip)}"` : ''}>${k}</span><span class="v"${tip ? ` title="${escapeHtml(tip)}"` : ''}>${v}</span>`;
  more.appendChild(extra);
  box.appendChild(more);
  const breakdown = buildEquipmentStatReport(p, c);
  const auditDetails = el('details', 'character-equipment-breakdown');
  auditDetails.dataset.statDetails = 'equipment-root';
  auditDetails.innerHTML = '<summary>Equipment Bonus Breakdown</summary><p class="character-breakdown-note">Live totals use combat calculations. Equipment contributions include items, sockets, powers and Covenant sets; other active sources remain in the character total. Select a stat for its source details.</p>';
  const prefsKey = 'velscour:equipment-stat-browser:v1';
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(prefsKey) || '{}') || {}; } catch { prefs = {}; }
  const controls = el('div', 'character-breakdown-controls');
  const search = el('input', 'character-breakdown-search');
  search.type = 'search'; search.placeholder = 'Search every stat, item bonus, socket or modifier'; search.setAttribute('aria-label', 'Search equipment bonuses');
  search.value = typeof prefs.query === 'string' ? prefs.query : '';
  controls.appendChild(search);
  const filters = el('div', 'character-breakdown-filters');
  const addFilter = (key, label) => {
    const wrap = el('label', 'character-breakdown-filter');
    const input = el('input'); input.type = 'checkbox'; input.dataset.statFilter = key; input.checked = Boolean(prefs[key]);
    wrap.append(input, document.createTextNode(label)); filters.appendChild(wrap); return input;
  };
  const filterOver = addFilter('over', 'Show Overcapped Stats');
  const filterCapped = addFilter('capped', 'Show Capped Stats');
  const hideZero = addFilter('nonzero', 'Hide Zero-Value Stats');
  controls.appendChild(filters);
  auditDetails.appendChild(controls);

  const metricByKey = new Map(breakdown.rows.map((row) => [row.key, row]));
  const groups = breakdown.metricGroups.map((group) => ({ ...group, entries: [] }));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const modifierByKey = new Map(breakdown.metricGroups.flatMap((group) => group.modifiers.map((row) => [row.key, { ...row, group }])));
  const capStateFor = (key) => {
    const direct = metricByKey.get(key === 'resLight' ? 'resLightning' : key);
    if (direct) return direct.capState;
    if (key === 'resAll') {
      const resistances = ['resFire', 'resCold', 'resLightning', 'resPoison', 'resMagic'].map((id) => metricByKey.get(id)).filter(Boolean);
      if (resistances.some((row) => row.capState === 'over')) return 'over';
      if (resistances.length && resistances.every((row) => row.capState === 'at')) return 'at';
      if (resistances.some((row) => row.capState === 'approaching' || row.capState === 'at')) return 'approaching';
    }
    return 'uncapped';
  };
  const sourceLinesFor = (keys) => [...new Set(keys.flatMap((key) => {
    const modifier = modifierByKey.get(key);
    return (modifier?.sources || []).map((source) => {
      const equipped = source.slot === 'set' || source.slot === 'bonus' ? null : c.equip[source.slot];
      const name = equipped ? itemName(equipped) : source.name;
      const label = source.slot === 'set' || source.slot === 'bonus' ? source.name : `${SLOT_NAMES[source.slot] || source.slot}: ${name}`;
      return `${label} ${source.value > 0 ? '+' : ''}${Math.round(source.value * 10) / 10}${modifier.unit}`;
    });
  }))];
  const relatedKeys = (key) => ({
    maxHealth: ['life', 'lifePct', 'vit', 'allAttr'], maxMana: ['mana', 'int', 'allAttr'],
    armor: ['armor', 'baseArmor', 'armorPct', 'str', 'allAttr'],
    str: ['str', 'allAttr'], dex: ['dex', 'allAttr'], vit: ['vit', 'allAttr'], int: ['int', 'allAttr'],
    resFire: ['resFire', 'resAll'], resCold: ['resCold', 'resAll'], resLightning: ['resLight', 'resAll'], resPoison: ['resPoison', 'resAll'], resMagic: ['resAll'],
    critChance: ['critChance', 'dex', 'allAttr'], atkSpeed: ['atkSpeed', 'dex', 'allAttr'], castSpeed: ['castSpeed', 'int', 'allAttr'],
  }[key] || [key]);
  const capLabels = { below: 'Below cap', approaching: 'Near cap', at: 'At cap', over: 'Over cap', uncapped: 'No cap' };
  const itemPowerText = (slot) => {
    const item = breakdown.audit.bySlot?.[slot], equipped = c.equip[slot], lines = [];
    if (!item || !equipped) return lines;
    const gems = equipped.gems || [];
    const gemNames = gems.map((gem) => gem?.gem ? gemName(gem.gem, gem.tier) : typeof gem === 'string' ? gem : gem?.name || gem?.type).filter(Boolean);
    if (gemNames.length) lines.push(`Sockets: ${gemNames.join(', ')}`);
    const glyph = (breakdown.audit.itemPowers || []).find((power) => power.slot === slot);
    if (glyph && POWERS[glyph.power]) lines.push(`${glyph.glyph || 'Item power'}: ${powerText(POWERS[glyph.power], powerLevel(glyph.ilvl, 5))}`);
    for (const augment of item.aug || item.augments || []) { const def = AUGMENTS[augment.id]; if (def) lines.push(`${def.name} (${augTarget(augment)}): ${describeAugment(augment, { itemLevel: equipped?.ilvl })}`); }
    if (item.legendary) lines.push(legendaryDesc(c.equip[slot]));
    return lines;
  };
  let selectedDetail = null, selectedEntryButton = null, detailPane = null;
  const makeEntry = (row, group, modifier = modifierByKey.get(row.key)) => {
    const state = row.capState || capStateFor(row.key), unit = row.unit ?? modifier?.unit ?? '';
    const equipment = row.rawEquipmentText || `${Math.round((row.rawEquipment ?? modifier?.raw ?? 0) * 10) / 10}${unit}`;
    const total = row.combined ?? modifier?.combined ?? modifier?.raw ?? 0;
    const effective = row.effectiveText || `${Math.round((row.effective ?? total) * 10) / 10}${unit}`;
    const keys = relatedKeys(row.key), capMetric = metricByKey.get(row.key === 'resLight' ? 'resLightning' : row.key);
    const cap = row.cap ?? capMetric?.cap ?? (row.key === 'resAll' ? 75 : null);
    const excess = row.excess || capMetric?.excess || (cap == null ? 0 : Math.max(0, total - cap));
    const capText = cap == null ? 'No Cap' : `${capLabels[state]} · ${Math.round(cap * 10) / 10}${unit}${excess > 0 ? ` · +${Math.round(excess * 10) / 10} over` : ''}`;
    const detailCap = cap == null ? 'No hard cap' : `Cap ${cap}${unit}; ${Math.max(0, excess)}${unit} above cap`;
    const sourceLines = sourceLinesFor(keys);
    if (row.key === 'weaponBase') {
      for (const [slot, item] of Object.entries(breakdown.audit.bySlot || {})) if (item.weapon) sourceLines.push(`${SLOT_NAMES[slot] || slot}: ${itemName(c.equip[slot])} ${Math.round(item.weapon[0])}-${Math.round(item.weapon[1])} base damage`);
    }
    const searchable = `${group.name} ${row.label} ${row.note || ''} ${equipment} ${sourceLines.join(' ')} ${modifier?.sources.map((source) => `${source.name} ${source.value}`).join(' ') || ''}`.toLocaleLowerCase();
    const entry = el('article', `character-stat-card cap-${state}`);
    entry.dataset.statEntry = row.key; entry.dataset.category = group.id; entry.dataset.capState = state;
    entry.dataset.zero = String(Math.abs(total) < 0.0001 && Math.abs(Number(modifier?.raw || 0)) < 0.0001 && Math.abs(Number(row.effective ?? total)) < 0.0001);
    entry.dataset.search = searchable;
    const toggle = el('button', 'character-stat-row'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = `<span class="character-stat-name">${escapeHtml(row.label)}</span><span class="character-stat-eq" data-label="Equipment">${escapeHtml(equipment)}</span><span class="character-stat-total" data-label="Total">${Math.round(total * 10) / 10}${escapeHtml(unit)}</span><span class="character-stat-effective" data-label="Effective">${escapeHtml(effective)}</span><span class="character-stat-cap" data-label="Cap / Overcap">${escapeHtml(capText)}</span>`;
    const detail = el('div', 'character-stat-detail'); detail.hidden = false; detail.dataset.statKey = row.key;
    const sources = el('div', 'character-stat-detail-sources');
    sources.innerHTML = `<b>Equipment sources</b><span>${sourceLines.length ? sourceLines.map(escapeHtml).join('<br>') : 'No direct equipment contribution; this value may come from attributes or other active sources.'}</span>`;
    detail.appendChild(sources);
    const slots = new Set(keys.flatMap((key) => (modifierByKey.get(key)?.sources || []).filter((source) => source.slot !== 'set' && source.slot !== 'bonus').map((source) => source.slot)));
    for (const slot of slots) for (const text of itemPowerText(slot)) detail.appendChild(el('div', 'character-stat-detail-source', escapeHtml(text)));
    for (const set of (breakdown.audit.setSources || []).filter((candidate) => (candidate.stats || []).some(([key]) => keys.includes(key)))) {
      const power = set.power && POWERS[set.power];
      const bonuses = (set.stats || []).filter(([key]) => keys.includes(key)).map(([key, value]) => `${key} ${value > 0 ? '+' : ''}${Math.round(value * 10) / 10}`).join(' · ');
      detail.appendChild(el('div', 'character-stat-detail-source', `${escapeHtml(set.name)} (${set.pieces} pieces)${power ? ` · ${escapeHtml(powerText(power, powerLevel(set.ilvl, 3)))}` : ''}${bonuses ? ` · ${escapeHtml(bonuses)}` : ''}`));
    }
    detail.appendChild(el('div', 'character-stat-detail-formula', `${escapeHtml(row.diminishing || 'No diminishing returns')} · ${escapeHtml(row.note || modifier?.label || '')} · ${detailCap}${row.wasted > 0 ? ` · ${row.wasted}${unit} is wasted after overflow conversion` : ''}`));
    toggle.addEventListener('click', () => {
      const opening = selectedDetail !== detail;
      selectedEntryButton?.setAttribute('aria-expanded', 'false');
      selectedDetail?.remove();
      if (opening) {
        detailPane.replaceChildren(detail); detailPane.hidden = false;
        selectedDetail = detail; selectedEntryButton = toggle;
      } else {
        detailPane.replaceChildren(); detailPane.hidden = true;
        selectedDetail = null; selectedEntryButton = null;
      }
      toggle.setAttribute('aria-expanded', String(opening));
    });
    entry.append(toggle);
    return entry;
  };
  for (const group of breakdown.metricGroups) {
    const target = groupById.get(group.id), seen = new Set();
    for (const row of group.metrics) { target.entries.push(makeEntry(row, target)); seen.add(row.key); }
    for (const row of group.modifiers) if (!seen.has(row.key)) target.entries.push(makeEntry(row, target, row));
  }

  const nav = el('nav', 'character-stat-categories'); nav.setAttribute('aria-label', 'Stat categories');
  const browserBody = el('div', 'character-breakdown-body');
  const resultHeader = el('div', 'character-breakdown-result-header');
  const resultTitle = el('h3', 'character-breakdown-result-title'), resultCount = el('span', 'character-breakdown-result-count');
  resultHeader.append(resultTitle, resultCount);
  const results = el('div', 'character-breakdown-results');
  detailPane = el('div', 'character-stat-selected-detail'); detailPane.hidden = true;
  const categoryDefs = [{ id: 'all', name: 'All Stats' }, ...groups.map(({ id, name }) => ({ id, name }))];
  const categoryButtons = new Map();
  for (const category of categoryDefs) {
    const button = el('button', 'character-stat-category'); button.type = 'button'; button.dataset.category = category.id;
    const count = category.id === 'all' ? groups.reduce((sum, group) => sum + group.entries.length, 0) : groupById.get(category.id)?.entries.length || 0;
    button.innerHTML = `<span>${escapeHtml(category.name)}</span><small>${count}</small>`;
    nav.appendChild(button); categoryButtons.set(category.id, button);
  }
  browserBody.append(resultHeader, results, detailPane);
  const layout = el('div', 'character-breakdown-layout'); layout.append(nav, browserBody);
  auditDetails.appendChild(layout);
  let selectedCategory = categoryButtons.has(prefs.category) ? prefs.category : 'all';
  const persistPrefs = () => { try { localStorage.setItem(prefsKey, JSON.stringify({ category: selectedCategory, query: search.value, over: filterOver.checked, capped: filterCapped.checked, nonzero: hideZero.checked })); } catch { /* preferences are optional */ } };
  const allEntries = groups.flatMap((group) => group.entries.map((entry) => ({ group, entry })));
  const renderResults = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const selected = selectedCategory === 'all' || query ? allEntries : allEntries.filter(({ group }) => group.id === selectedCategory);
    const visible = selected.filter(({ entry }) => (!query || entry.dataset.search.includes(query))
      && (!filterOver.checked || entry.dataset.capState === 'over')
      && (!filterCapped.checked || entry.dataset.capState !== 'uncapped')
      && (!hideZero.checked || entry.dataset.zero !== 'true'));
    resultTitle.textContent = query ? 'Search Results' : categoryDefs.find((category) => category.id === selectedCategory)?.name || 'All Stats';
    resultCount.textContent = `${visible.length} ${visible.length === 1 ? 'stat' : 'stats'}`;
    for (const button of categoryButtons.values()) { const selectedNow = button.dataset.category === selectedCategory; button.classList.toggle('selected', selectedNow); button.setAttribute('aria-current', selectedNow ? 'page' : 'false'); }
    results.replaceChildren();
    const tableHeader = el('div', 'character-stat-table-header');
    tableHeader.innerHTML = '<span>Stat</span><span>Equipment</span><span>Total</span><span>Effective</span><span>Cap / Overcap</span>';
    results.appendChild(tableHeader);
    for (const { group, entry } of visible) {
      entry.dataset.groupLabel = group.name;
      results.appendChild(entry);
    }
    if (!visible.length) results.appendChild(el('div', 'character-stat-empty', 'No stats match the current search and filters.'));
    if (selectedDetail && !visible.some(({ entry }) => entry.dataset.statEntry === selectedDetail.dataset.statKey)) {
      selectedEntryButton?.setAttribute('aria-expanded', 'false');
      selectedDetail.remove(); detailPane.replaceChildren(); detailPane.hidden = true;
      selectedDetail = null; selectedEntryButton = null;
    }
    persistPrefs();
  };
  for (const button of categoryButtons.values()) button.addEventListener('click', () => {
    selectedCategory = button.dataset.category;
    selectedEntryButton?.setAttribute('aria-expanded', 'false');
    selectedDetail?.remove(); detailPane.replaceChildren(); detailPane.hidden = true;
    selectedDetail = null; selectedEntryButton = null;
    renderResults();
  });
  for (const control of [search, filterOver, filterCapped, hideZero]) control.addEventListener(control === search ? 'input' : 'change', renderResults);
  renderResults();
  const itemPowers = breakdown.audit.itemPowers || [];
  const powerItems = Object.entries(breakdown.audit.bySlot || {}).filter(([slot, item]) => item.legendary || (item.aug || item.augments || []).length || itemPowers.some((power) => power.slot === slot));
  const setPowers = breakdown.audit.setSources || [];
  let powers = null;
  if (powerItems.length || setPowers.length) {
    powers = el('details', 'character-breakdown-section');
    powers.dataset.statDetails = 'equipment-powers';
    powers.innerHTML = '<summary>Equipment powers and skill augments</summary>';
    for (const [slot, item] of powerItems) {
      const equipped = c.equip[slot], descriptions = [];
      if (equipped?.legendary) descriptions.push(legendaryDesc(equipped));
      const glyphPower = itemPowers.find((power) => power.slot === slot);
      if (glyphPower && POWERS[glyphPower.power]) descriptions.push(`${glyphPower.glyph}: ${powerText(POWERS[glyphPower.power], powerLevel(glyphPower.ilvl, 5))}`);
      for (const aug of item.aug || item.augments || []) {
        const A = AUGMENTS[aug.id];
        if (A) {
          let text = describeAugment(aug, { itemLevel: aug.itemLevel || equipped?.ilvl });
          descriptions.push(`${A.name} (${augTarget(aug)}): ${text}`);
        }
      }
      const source = el('div', 'character-power-source');
      source.append(el('span', 'character-power-slot', escapeHtml(SLOT_NAMES[slot] || slot)), el('b', 'character-power-item', escapeHtml(itemName(equipped))), el('span', 'character-power-description', escapeHtml(descriptions.join(' '))));
      powers.appendChild(source);
    }
    for (const set of setPowers) {
      const power = set.power && POWERS[set.power];
      const desc = power ? powerText(power, powerLevel(set.ilvl, 3)) : '';
      const bonuses = set.stats.map(([key, value]) => `${key} ${value > 0 ? '+' : ''}${Math.round(value * 10) / 10}`).join(' · ');
      const source = el('div', 'character-power-source');
      source.append(el('span', 'character-power-slot', 'Covenant Set'), el('b', 'character-power-item', `${escapeHtml(set.name)} (${set.pieces} pieces)`), el('span', 'character-power-description', escapeHtml([desc, bonuses].filter(Boolean).join(' · '))));
      powers.appendChild(source);
    }
  }
  box.appendChild(el('div', 'character-history', `Kills ${fmtInt(c.kills || 0)} · Deaths ${fmtInt(c.deaths || 0)} · Deepest ${c.deepest || 0}`));
  return { box, auditDetails, powers };
}

/** Attribute points spent so far (everything over the class's starting attributes). */
const attrsSpent = () => { const c = G.char, B = CLASSES[c.classId].base; return ['str', 'dex', 'vit', 'int'].reduce((a, k) => a + Math.max(0, c.attrs[k] - B[k]), 0); };
export const attrRespecCost = (lv) => 25 * lv * lv;
/** Refund every spent attribute point (back to the class's starting attributes) for 25 gold x level squared. */
export function attrRespec() {
  const c = G.char, cost = attrRespecCost(c.level), n = attrsSpent();
  if (!n || c.gold < cost) return false;
  c.attrs = { ...c.attrs, ...CLASSES[c.classId].base };
  c.statPoints += n; c.gold -= cost;
  for (const slot of ['weapon', 'offhand']) {
    const it = c.equip[slot];
    if (it && !canEquipItem(c, it, slot)) unequip(slot);
  }
  sfx('buff');
  UI.log(`Attributes reset: <b>${n}</b> attribute points refunded for ${fmtInt(cost)} gold.`, '#ffd860');
  changed();
  return true;
}
function attrRespecDialog() {
  const c = G.char, cost = attrRespecCost(c.level), n = attrsSpent();
  if (c.gold < cost) { UI.log(`Respeccing attributes costs ${fmtInt(cost)} gold.`, '#ff8080'); sfx('error'); return; }
  UI.confirm('Respec Attributes', `Refund all <b>${n}</b> spent attribute points for <b class="gold-text">${fmtInt(cost)} gold</b> (25 x level&sup2;)?`, attrRespec, 'Respec');
}

export function autoAllocate() {
  allocateAttrs(G.char); // the class's recommended allocation (game/attrs.js)
  changed();
}

function equipmentColumn(c) {
  const left = el('div', 'col inv-equipment');
  const titleRow = el('div', 'inv-section-title');
  titleRow.appendChild(el('div', 'inv-title-label', 'Equipment'));
  const actions = el('div', 'inv-title-actions');
  const bagBtn = el('button', 'btn small', 'Bag');
  bagBtn.title = 'Open Inventory (I) to view your items';
  bagBtn.onclick = () => {
    sfx('ui');
    if (!UI.isOpen('inventory')) toggleInventory();
    else UI.focusPanel('inventory');
  };
  actions.appendChild(bagBtn);
  titleRow.appendChild(actions);
  left.appendChild(titleRow);

  const doll = el('div', 'paperdoll');
  for (const slot of EQUIPMENT_SLOT_GRID) {
    if (!slot) {
      const reserved = el('div', 'eslot eslot-reserved');
      reserved.setAttribute('aria-hidden', 'true'); reserved.setAttribute('inert', '');
      doll.appendChild(reserved);
      continue;
    }
    doll.appendChild(equipSlot(slot));
  }
  left.appendChild(doll);
  left.appendChild(vanityRow());
  if (c.classId === 'bard') left.appendChild(tabRow());
  return left;
}

export function renderCharacter(body, panel) {
  const c = G.char;
  if (panel && panel.root) panel.root.classList.add('character-panel');
  body.innerHTML = '';
  const wrap = el('div', 'inv-wrap character-view');
  wrap.appendChild(equipmentColumn(c));
  const { box, auditDetails, powers } = statsBlock();
  wrap.appendChild(box);
  const fullWidth = el('div', 'character-breakdown-fullwidth');
  fullWidth.appendChild(auditDetails);
  if (powers) fullWidth.appendChild(powers);
  wrap.appendChild(fullWidth);
  body.appendChild(wrap);
}

export function toggleCharacter() {
  if (UI.isOpen('character')) UI.closePanel('character');
  else UI.openPanel('character', 'Character', renderCharacter, { cls: 'character-panel', order: 'first' });
}

export function renderInventory(body, panel) {
  const previousRecommendationGlows = captureRecommendationFades(body);
  const c = G.char;
  activeEquipmentRecommendations = inventoryEquipmentRecommendations(c, G.settings.inventoryEquipmentRecommendationGlows !== false, G.settings.inventoryEquipmentRecommendationCategories);
  if (!Array.isArray(c.gemBag)) c.gemBag = Array(30).fill(null);
  if (panel && panel.root) panel.root.classList.add('inventory-panel');
  body.innerHTML = '';
  const wrap = el('div', 'inv-wrap bag-view');
  const mid = el('div', 'col inv-bag');

  const titleRow = el('div', 'inv-section-title');
  const label = el('div', 'inv-title-label');
  const bagUsed = c.bag.filter(Boolean).length;
  label.innerHTML = `Inventory <span>${bagUsed} / ${c.bag.length}</span>`;
  titleRow.appendChild(label);
  const actions = el('div', 'inv-title-actions');

  const sortControl = el('div', 'inventory-sort-control');
  const sortBtn = el('button', 'btn small', 'Sort');
  const sortMode = normalizeInventorySortMode(G.settings.inventorySortMode);
  const sortModeLabel = INVENTORY_SORT_MODES.find(({ id }) => id === sortMode)?.label || 'By Tier';
  sortBtn.dataset.inventorySort = 'true';
  sortBtn.title = `Sort inventory; next mode: ${INVENTORY_SORT_MODES.find(({ id }) => id === nextInventorySortMode(sortMode))?.label}. Locked items stay in place.`;
  sortBtn.onclick = () => {
    G.settings.inventorySortMode = nextInventorySortMode(G.settings.inventorySortMode);
    saveSettings();
    sortBag(G.settings.inventorySortMode);
    sfx('ui');
  };
  sortControl.append(sortBtn, el('span', 'inventory-sort-mode', sortModeLabel));
  sortControl.querySelector('.inventory-sort-mode').title = 'Current inventory sorting mode';
  actions.appendChild(sortControl);

  const recoveredItems = Array.isArray(c.equipmentRecovery) ? c.equipmentRecovery.length : 0;
  if (recoveredItems) {
    const recoveryBtn = el('button', 'btn small', `Equipment Recovery (${recoveredItems})`);
    recoveryBtn.title = 'Retrieve items preserved during the equipment update';
    recoveryBtn.onclick = () => { sfx('ui'); openEquipmentRecovery(); };
    actions.appendChild(recoveryBtn);
  }

  if (Stash.active) {
    const stashAllBtn = el('button', 'btn small', 'Deposit All');
    stashAllBtn.title = 'Move all unlocked items from backpack into storage chest';
    stashAllBtn.onclick = () => { sfx('ui'); Stash.stashAll('bag'); };
    actions.appendChild(stashAllBtn);
  }

  if (Reliquary.active && Reliquary.tab < openTabs()) {
    const vaultName = ['I', 'II', 'III', 'IV', 'V', 'VI'][Reliquary.tab] || (Reliquary.tab + 1);
    const stashAllBtn = el('button', 'btn small', 'Stash All');
    stashAllBtn.title = `Move all unlocked items from backpack into Vault ${vaultName}`;
    stashAllBtn.onclick = () => { sfx('ui'); Reliquary.stashAll('bag'); };
    actions.appendChild(stashAllBtn);
  }

  if (G.ui.vendor && G.ui.vendor.active) {
    const sellAllBtn = el('button', 'btn small', 'Sell all');
    sellAllBtn.title = 'Sell every unlocked, eligible piece of gear in your bag (gems are kept). Asks once.';
    sellAllBtn.disabled = !c.bag.some((b) => b && b.type === 'gear' && !b.locked);
    sellAllBtn.onclick = () => { sfx('ui'); G.ui.vendor.sellAll(); };
    actions.appendChild(sellAllBtn);
  }

  const statsBtn = el('button', 'btn small', `Stats${c.statPoints > 0 ? ` [${c.statPoints}]` : ''}`);
  statsBtn.title = 'Open Character (C) to view equipment and attributes';
  statsBtn.onclick = () => {
    sfx('ui');
    if (!UI.isOpen('character')) toggleCharacter();
    else UI.focusPanel('character');
  };
  actions.appendChild(statsBtn);

  titleRow.appendChild(actions);
  mid.appendChild(titleRow);

  if (G.settings.inventoryEquipmentRecommendationGlows !== false) {
    const legend = el('div', 'equipment-recommendation-legend');
    legend.setAttribute('aria-label', 'Equipment recommendation glow legend');
    const labels = { green: 'Direct Upgrade', yellow: 'Stat Upgrade', orange: 'Progression Upgrade', blue: 'Skill Synergy', purple: 'Class Set', red: 'Worst Downgrade' };
    const preferences = G.settings.inventoryEquipmentRecommendationCategories || DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES;
    for (const color of EQUIPMENT_RECOMMENDATION_CATEGORIES) {
      const label = el('label', `equipment-rec-key ${color}`);
      const checkbox = el('input');
      checkbox.type = 'checkbox'; checkbox.checked = preferences[color] !== false;
      checkbox.setAttribute('aria-label', `Show ${labels[color]} recommendation glow`);
      checkbox.title = `Show ${labels[color]} recommendation glow`;
      label.title = labels[color];
      label.append(checkbox, el('span', '', labels[color]));
      checkbox.addEventListener('change', () => {
        const current = G.settings.inventoryEquipmentRecommendationCategories || DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES;
        G.settings.inventoryEquipmentRecommendationCategories = { ...DEFAULT_EQUIPMENT_RECOMMENDATION_CATEGORIES, ...current, [color]: checkbox.checked };
        invalidateEquipmentRecommendations();
        saveSettings();
        UI.refresh();
      });
      legend.appendChild(label);
    }
    mid.appendChild(legend);
  }

  const bag = el('div', 'bag');
  for (let i = 0; i < c.bag.length; i++) bag.appendChild(bagSlot(i));
  mid.appendChild(bag);
  if (nextRowCost(c)) mid.appendChild(bagRowButton());

  const gemTitleRow = el('div', 'inv-section-title');
  gemTitleRow.style.marginTop = '8px';
  const gemUsed = c.gemBag.filter(Boolean).length;
  gemTitleRow.innerHTML = `<div class="inv-title-label">Gem Bag <span>${gemUsed} / ${c.gemBag.length}</span></div>`;
  const gemActions = el('div', 'inv-title-actions');
  const sortGemsBtn = el('button', 'btn small', 'Sort');
  sortGemsBtn.title = 'Sort gems and runes by tier and grade';
  sortGemsBtn.onclick = () => { sortGemBag(); sfx('ui'); };
  gemActions.appendChild(sortGemsBtn);

  if (Stash.active) {
    const stashGemsBtn = el('button', 'btn small', 'Deposit Gems');
    stashGemsBtn.title = 'Move all unlocked gems from Gem Bag into storage chest';
    stashGemsBtn.onclick = () => { sfx('ui'); Stash.stashAll('gemBag'); };
    gemActions.appendChild(stashGemsBtn);
  }

  if (Reliquary.active && Reliquary.tab < openTabs()) {
    const vaultName = ['I', 'II', 'III', 'IV', 'V', 'VI'][Reliquary.tab] || (Reliquary.tab + 1);
    const stashGemsBtn = el('button', 'btn small', 'Stash Gems');
    stashGemsBtn.title = `Move all unlocked gems from Gem Bag into Vault ${vaultName}`;
    stashGemsBtn.onclick = () => { sfx('ui'); Reliquary.stashAll('gemBag'); };
    gemActions.appendChild(stashGemsBtn);
  }

  if (G.ui.vendor && G.ui.vendor.active) {
    const sellGemsBtn = el('button', 'btn small', 'Sell gems');
    sellGemsBtn.title = 'Sell all unlocked gems in your Gem Bag. Asks once.';
    sellGemsBtn.disabled = !c.gemBag || !c.gemBag.some((b) => b && b.type === 'gem' && !b.locked);
    sellGemsBtn.onclick = () => { sfx('ui'); G.ui.vendor.sellAllGems(); };
    gemActions.appendChild(sellGemsBtn);
  }

  gemTitleRow.appendChild(gemActions);
  mid.appendChild(gemTitleRow);

  const gemBagEl = el('div', 'bag gem-bag');
  for (let i = 0; i < c.gemBag.length; i++) gemBagEl.appendChild(gemBagSlot(i));
  mid.appendChild(gemBagEl);
  const gemBagBuyBtn = gemBagRowButton(c);
  if (gemBagBuyBtn) mid.appendChild(gemBagBuyBtn);

  const info = el('div', 'row inv-bag-actions');
  info.innerHTML = `<span class="gold-text">◉ ${fmtInt(c.gold)} gold</span><span class="dim">· Potions: <span style="color:#ff6060" title="${potionStockSummary(c, 'hp')}">${c.potions.hp}</span> / <span style="color:#6a8aff" title="${potionStockSummary(c, 'mp')}">${c.potions.mp}</span> / <span style="color:#c060ff" title="${potionStockSummary(c, 'rejuv')}">${c.potions.rejuv}</span> / <span style="color:#ffa020" title="${potionStockSummary(c, 'fury')}">${c.potions.fury}</span></span>`;
  mid.appendChild(info);
  wrap.appendChild(mid);
  body.appendChild(wrap);
  appendRecommendationFades(body, previousRecommendationGlows);
}

/** Buy the next bag row: 10 more slots, each row twice the gold of the last (data/bag.js). */
function bagRowButton() {
  const c = G.char, cost = nextRowCost(c), row = bagRows(c) + 1;
  const b = el('button', 'btn small bag-buy' + (c.gold < cost ? ' poor' : ''), `+ Bag row ${row} of ${BAG_MAX_ROWS} · <span class="gold-text">${fmtInt(cost)} gold</span>`);
  b.title = '10 more bag slots. Each row costs twice the last.';
  b.onclick = () => {
    if (G.char.gold < cost) { UI.log(`Bag row ${row} costs ${fmtInt(cost)} gold.`, '#ff8080'); sfx('error'); return; }
    sfx('ui');
    UI.confirm('Buy a Bag Row', `Add bag row <b>${row}</b> (10 slots) for <b class="gold-text">${fmtInt(cost)} gold</b>?`, () => {
      if (!buyBagRow(G.char)) { sfx('error'); return; }
      sfx('gold');
      UI.log(`Your bag grows: row <b>${row}</b> added for ${fmtInt(cost)} gold.`, '#ffd860');
      changed();
    }, 'Buy');
  };
  return b;
}

function gemBagRowButton(c) {
  const rows = gemBagRows(c);
  if (rows >= GEM_BAG_MAX_ROWS) return null;
  const next = rows + 1;
  const cost = nextGemBagRowCost(c);
  const can = canBuyGemBagRow(c);
  const gold = Math.max(0, Number(c.gold) || 0);
  const b = el('button', 'btn small bag-buy gem-bag-buy' + (can ? '' : ' poor'), '');
  b.disabled = !can;
  b.setAttribute('aria-label', `Buy Gem Bag row ${next} of ${GEM_BAG_MAX_ROWS} for ${fmtInt(cost)} gold`);
  b.textContent = `+ Gem Bag row ${next} of ${GEM_BAG_MAX_ROWS} (${fmtInt(cost)} gold)`;
  b.title = can ? `Buy 10 more Gem Bag slots for ${fmtInt(cost)} gold` : `Costs ${fmtInt(cost)} gold; you have ${fmtInt(gold)} gold`;
  b.onclick = () => {
    sfx('ui');
    if (!canBuyGemBagRow(c)) {
      UI.log(`Gem Bag row ${next} costs ${fmtInt(nextGemBagRowCost(c))} gold. You have ${fmtInt(Math.max(0, Number(c.gold) || 0))}.`, '#ff8080');
      return;
    }
    UI.dialog({
      title: `Gem Bag row ${next} of ${GEM_BAG_MAX_ROWS}`,
      html: `<p>Expand your Gem Bag by 1 row (10 slots) for <b class="gold-text">${fmtInt(cost)} gold</b>?</p>`,
      buttons: [
        { label: 'Cancel' },
        { label: `Buy for ${fmtInt(cost)} gold`, cls: 'red', fn: () => {
          if (buyGemBagRow(c)) {
            sfx('gold');
            UI.log(`Gem Bag row <b>${next}</b> added for ${fmtInt(cost)} gold.`, '#ffd860');
            changed();
            const panel = UI.panels?.get('inventory');
            if (panel) renderInventory(panel.body);
          } else { sfx('error'); UI.log(`Purchase failed. Row ${gemBagRows(c) + 1} costs ${fmtInt(nextGemBagRowCost(c))} gold; you have ${fmtInt(Math.max(0, Number(c.gold) || 0))}.`, '#ff8080'); }
        }},
      ],
    });
  };
  return b;
}

const INVENTORY_EQUIPMENT_SLOT_ORDER = Object.freeze({
  weapon: 0, offhand: 1, head: 2, shoulders: 3, body: 4, bracers: 5,
  hands: 6, belt: 7, legs: 8, feet: 9, cloak: 10, necklace: 11, ring: 12, trinket: 13, classRelic: 14,
});
const INVENTORY_TYPE_ORDER = Object.freeze({ gear: 0, sigil: 1, gem: 2, potion: 3, consumable: 4, miscellaneous: 5 });

function inventoryClassFit(item, classId) {
  if (!classId || item?.type !== 'gear') return 0;
  const restrictions = [];
  if (item.classId) restrictions.push([item.classId]);
  const equipmentClasses = equipmentClassIds(item);
  if (equipmentClasses.length) restrictions.push(equipmentClasses);
  else if (['weapon', 'offhand'].includes(item.slot) && armsReason(classId, item)) restrictions.push([]);
  const covenantClass = item.cset && COVENANT_BY_ID[item.cset]?.classId;
  if (covenantClass) restrictions.push([covenantClass]);
  const legendaryClass = item.legendary && LEGENDARY[item.legendary]?.classId;
  if (legendaryClass) restrictions.push([legendaryClass]);
  return restrictions.every((allowed) => allowed.includes(classId)) ? 0 : 1;
}

function inventoryItemGroup(item) {
  if (item?.type === 'gear') return INVENTORY_TYPE_ORDER.gear;
  if (item?.type === 'gem') return item.gem && GEMS[item.gem]?.sigil ? INVENTORY_TYPE_ORDER.sigil : INVENTORY_TYPE_ORDER.gem;
  if (item?.type === 'potion') return INVENTORY_TYPE_ORDER.potion;
  if (['sheet', 'banner_kit', 'consumable', 'material'].includes(item?.type)) return INVENTORY_TYPE_ORDER.consumable;
  return INVENTORY_TYPE_ORDER.miscellaneous;
}

function inventoryStableValue(value) {
  if (Array.isArray(value)) return value.map(inventoryStableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, inventoryStableValue(value[key])]));
}

function inventoryItemIdentity(item) {
  return String(item?.uid || item?.id || item?.rid || item?.name || item?.uname || JSON.stringify(inventoryStableValue(item || {})));
}

function inventoryStackKey(item) {
  if (!item || item.locked || item.type === 'gear') return null;
  const explicitMax = Number(item.maxStack ?? item.stackMax);
  if (item.type !== 'gem' && !(item.stackable === true || (Number.isFinite(explicitMax) && explicitMax > 1))) return null;
  const omit = new Set(['uid', 'count', 'quantity', 'stackable', 'locked']);
  const detail = JSON.stringify(inventoryStableValue(Object.fromEntries(Object.entries(item).filter(([key]) => !omit.has(key)))));
  return `${item.type || 'item'}:${detail}`;
}

function consolidateInventoryStacks(items) {
  const result = [];
  const stacks = new Map();
  for (const item of items) {
    const key = inventoryStackKey(item);
    if (!key) { result.push(item); continue; }
    const maximum = item.type === 'gem' ? Infinity : Math.max(1, Number(item.maxStack ?? item.stackMax) || Infinity);
    const countField = Object.hasOwn(item, 'quantity') && !Object.hasOwn(item, 'count') ? 'quantity' : 'count';
    let remaining = Math.max(1, Number(item[countField]) || 1);
    const originalCount = remaining;
    const compatible = stacks.get(key) || [];
    for (const stack of compatible) {
      const field = stack.countField;
      const currentCount = Math.max(1, Number(stack.item[field]) || 1);
      const room = maximum - currentCount;
      if (room <= 0) continue;
      const moved = Math.min(room, remaining);
      stack.item[field] = currentCount + moved;
      remaining -= moved;
      if (!remaining) break;
    }
    const mergedIntoExisting = remaining < originalCount;
    let firstNewStack = true;
    while (remaining > 0) {
      const amount = Math.min(maximum, remaining);
      const stackItem = firstNewStack && !mergedIntoExisting ? item : { ...item };
      if (stackItem !== item && item.uid) stackItem.uid = newUid();
      stackItem[countField] = amount;
      result.push(stackItem);
      compatible.push({ item: stackItem, countField });
      remaining -= amount;
      firstNewStack = false;
    }
    if (compatible.length) stacks.set(key, compatible);
  }
  return result;
}

function compareInventoryItems(a, b, mode, character, evaluationCache) {
  const sellValue = (item) => {
    if (!evaluationCache.values.has(item)) {
      const sellBonusPct = Number(character?.sellBonusPct ?? G.player?.st?.markSell) || 0;
      evaluationCache.values.set(item, itemVendorSellPrice(item, { sellBonusPct, quantity: Math.max(1, Number(item.count ?? item.quantity) || 1) }));
    }
    return evaluationCache.values.get(item);
  };
  const replacement = (item) => {
    if (!evaluationCache.replacements.has(item)) evaluationCache.replacements.set(item, bestEquipmentReplacement(character, item));
    return evaluationCache.replacements.get(item);
  };
  if (mode === 'value') {
    const byValue = sellValue(b) - sellValue(a);
    if (byValue) return byValue;
  }
  const group = inventoryItemGroup(a) - inventoryItemGroup(b);
  if (group) return group;
  if (a.type === 'gear' && b.type === 'gear') {
    const slot = () => (INVENTORY_EQUIPMENT_SLOT_ORDER[a.slot] ?? 99) - (INVENTORY_EQUIPMENT_SLOT_ORDER[b.slot] ?? 99);
    const classFit = () => inventoryClassFit(a, character?.classId) - inventoryClassFit(b, character?.classId);
    const tier = () => equipmentTierOf(b) - equipmentTierOf(a);
    const itemLevel = () => (Number(b.ilvl) || 0) - (Number(a.ilvl) || 0);
    const setName = () => String(a.cset || '').localeCompare(String(b.cset || ''));
    const damage = () => {
      const aDamage = Array.isArray(a.dmg) ? a.dmg.reduce((sum, value) => sum + (Number(value) || 0), 0) : 0;
      const bDamage = Array.isArray(b.dmg) ? b.dmg.reduce((sum, value) => sum + (Number(value) || 0), 0) : 0;
      return bDamage - aDamage;
    };
    const stableGear = () => (Number(b.upg) || 0) - (Number(a.upg) || 0) || damage() || itemArmor(b) - itemArmor(a) ||
      (Number(b.sockets) || 0) - (Number(a.sockets) || 0) || String(a.base || '').localeCompare(String(b.base || '')) ||
      String(itemName(a) || '').localeCompare(String(itemName(b) || '')) || inventoryItemIdentity(a).localeCompare(inventoryItemIdentity(b));
    if (mode === 'value') return slot() || classFit() || tier() || itemLevel() || setName() || stableGear();
    if (mode === 'set') {
      const aSet = a.cset ? 0 : 1, bSet = b.cset ? 0 : 1;
      return aSet - bSet || setName() || slot() || tier() || itemLevel() || classFit() || stableGear();
    }
    if (mode === 'class') {
      const aReplacement = replacement(a);
      const bReplacement = replacement(b);
      const aEligible = aReplacement ? 0 : 1, bEligible = bReplacement ? 0 : 1;
      return aEligible - bEligible || classFit() ||
        ((Number(bReplacement?.delta) || 0) - (Number(aReplacement?.delta) || 0)) || tier() || itemLevel() || slot() || setName() || stableGear();
    }
    if (mode === 'itemLevel') return itemLevel() || tier() || slot() || classFit() || setName() || stableGear();
    if (mode === 'type') return slot() || classFit() || tier() || itemLevel() || setName() || stableGear();
    return tier() || slot() || classFit() || itemLevel() || setName() || stableGear();
  }
  if (a.type === 'gem' && b.type === 'gem') {
    const type = String(a.gem || '').localeCompare(String(b.gem || ''));
    if (type) return type;
    return (Number(b.tier) || 0) - (Number(a.tier) || 0) || inventoryItemIdentity(a).localeCompare(inventoryItemIdentity(b));
  }
  if (a.type === 'potion' && b.type === 'potion') {
    return String(a.kind || a.potion || a.name || '').localeCompare(String(b.kind || b.potion || b.name || '')) ||
      (Number(b.rank ?? b.tier ?? b.level) || 0) - (Number(a.rank ?? a.tier ?? a.level) || 0) ||
      inventoryItemIdentity(a).localeCompare(inventoryItemIdentity(b));
  }
  const type = String(a.type || '').localeCompare(String(b.type || ''));
  if (type) return type;
  const kind = String(a.kind || a.subtype || a.itemType || '').localeCompare(String(b.kind || b.subtype || b.itemType || ''));
  if (kind) return kind;
  const name = String(a.name || a.uname || '').localeCompare(String(b.name || b.uname || ''));
  if (name) return name;
  const rank = (Number(b.rank ?? b.tier ?? b.ilvl) || 0) - (Number(a.rank ?? a.tier ?? a.ilvl) || 0);
  if (rank) return rank;
  const count = (Number(b.count ?? b.quantity) || 0) - (Number(a.count ?? a.quantity) || 0);
  return count || inventoryItemIdentity(a).localeCompare(inventoryItemIdentity(b));
}

/** Sort unlocked backpack items predictably; locked objects remain in their original slots. */
export function sortBag(mode = G.settings.inventorySortMode) {
  const c = G.char;
  if (!c) return;
  mode = normalizeInventorySortMode(mode);
  if (!Array.isArray(c.bag)) c.bag = Array(60).fill(null);
  const original = c.bag;
  const lockedIndices = new Set();
  const unlocked = [];
  const evaluationCache = { values: new WeakMap(), replacements: new WeakMap() };
  for (let index = 0; index < original.length; index++) {
    const item = original[index];
    if (!item) continue;
    if (item.locked) lockedIndices.add(index);
    else unlocked.push(item);
  }
  unlocked.sort((a, b) => compareInventoryItems(a, b, mode, c, evaluationCache));
  const items = consolidateInventoryStacks(unlocked);
  items.sort((a, b) => compareInventoryItems(a, b, mode, c, evaluationCache));
  const bagLen = Math.max(60, original.length, items.length + lockedIndices.size);
  let next = 0;
  c.bag = Array.from({ length: bagLen }, (_, index) => {
    if (lockedIndices.has(index)) return original[index];
    return items[next++] || null;
  });
  UI.selected = null;
  changed();
}

export function sortGemBag() {
  const c = G.char;
  if (!Array.isArray(c.gemBag)) c.gemBag = Array(30).fill(null);
  const original = c.gemBag;
  const lockedIndices = new Set(), unlocked = [];
  const evaluationCache = { values: new WeakMap(), replacements: new WeakMap() };
  for (let index = 0; index < original.length; index++) {
    const item = original[index];
    if (!item) continue;
    if (item.locked) lockedIndices.add(index);
    else unlocked.push(item);
  }
  unlocked.sort((a, b) => compareInventoryItems(a, b, 'tier', c, evaluationCache));
  const items = consolidateInventoryStacks(unlocked);
  items.sort((a, b) => compareInventoryItems(a, b, 'tier', c, evaluationCache));
  const gemLen = Math.max(30, original.length, items.length + lockedIndices.size);
  let next = 0;
  c.gemBag = Array.from({ length: gemLen }, (_, index) => {
    if (lockedIndices.has(index)) return original[index];
    return items[next++] || null;
  });
  UI.selected = null;
  changed();
}

export function toggleInventory() {
  if (UI.isOpen('inventory')) UI.closePanel('inventory');
  else UI.openPanel('inventory', 'Inventory', renderInventory, { cls: 'inventory-panel', order: 'last' });
}

export { addToBag, GEMS };
