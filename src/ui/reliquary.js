// The Reliquary panel (town, beside the storage chest): six vault tabs shared by every hero, and the Codex of every
// Class Relic, Covenant piece, Glyphword and Sigil collection (game/reliquary.js holds the data).
import { G } from '../state.js';
import { el, escapeHtml, fmtInt } from '../core/util.js';
import { sfx } from '../core/audio.js';
import { UI, draggable, droppable } from './ui.js';
import { itemCell, itemTooltip, itemGearTip, rarityClass } from './itemui.js';
import { changed, renderInventory } from './inventory.js';
import { addToBag } from '../game/player.js';
import { reliquary, saveReliquary, openTabs, codexProgress, codexEntries, MILESTONES, VAULT_TABS, codexTitle, noteFind, covenantCodexTier, MAX_RELIQUARY_GOLD, transferReliquaryGold } from '../game/reliquary.js';
import { writeSave } from '../game/save.js';
import { RELIC_COLORS, SIGILS, SLOT_NAMES, makeGem, itemName, sigilMinDepth, equipmentTierOf, EQUIPMENT_TIERS } from '../data/items.js';
import { COVENANT_BY_ID, makeCovenant, GLYPHWORDS } from '../data/relics.js';
import { CLASS_RELIC_TYPES, CLASS_RELIC_EFFECTS } from '../data/class-relics.js';
import { CLASSES } from '../data/classes.js';
import { itemIconURL } from './icons.js';
import { reliquaryTabRows, nextReliquaryRowCost, canBuyReliquaryRow, buyReliquaryRow, storageExpansionUnlocked, RELIQUARY_MAX_ROWS } from '../data/bag.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const KIND = { h: ['Class Relics', '#d9b45a'], c: ['Covenant pieces', RELIC_COLORS.cov], g: ['Glyphwords', RELIC_COLORS.glyph], s: ['Sigil Stones', '#ffd88a'] };
const UNLOCK = ['', '', 'Opens at 25% of the Codex', 'Opens when a Town Commission line is finished', 'Opens when three Town Commission lines are finished', 'Opens at 80% of the Codex'];
// Codex pictures: one sample item per entry (built once; the real finds are wherever the heroes keep them)
const icons = new Map();
function entryIcon(e) {
  let u = icons.get(e.key);
  if (u) return u;
  const it = e.kind === 'h' ? { type:'gear', slot:'classRelic', classId:e.classId, abilityId:e.abilityId, legendary:e.effectId, baseName:CLASS_RELIC_TYPES[e.classId]?.name || 'Relic', icon:'class-relic', equipmentTier:4, rarity:4, tier:4, ilvl:101 } : e.kind === 'c' ? makeCovenant(100, { pieceId: e.key.slice(2), preview: true }) : e.kind === 's' ? makeGem('sig', e.rank) : null;
  u = it ? itemIconURL(it) : null;
  icons.set(e.key, u);
  return u;
}

export function sortVault(tab, by = 'type') {
  const r = reliquary();
  const t = r?.tabs?.[tab];
  if (!Array.isArray(t)) return;
  const TYPE_ORDER = ['helm', 'chest', 'gloves', 'boots', 'weapon', 'shield', 'ring', 'amulet', 'belt'];
  const kind = (it) => (it.type === 'gear' ? TYPE_ORDER.indexOf(it.slot) + 1 || 9 : it.type === 'gem' ? 10 : 11);
  const items = t.filter(Boolean).sort((a, b) => {
    const k = kind(a) - kind(b), r = equipmentTierOf(b) - equipmentTierOf(a);
    return (by === 'rarity' ? r || k : k || r) || (a.gem || '').localeCompare(b.gem || '') || (b.tier || 0) - (a.tier || 0) || (b.ilvl || 0) - (a.ilvl || 0);
  });
  r.tabs[tab] = t.map((_, i) => items[i] || null);
  saveReliquary();
}

export const Reliquary = {
  active: false,
  tab: 0,
  selected: null,
  query: '',
  classRelicClass: 'all',
  lastScrollTop: 0,
  open() {
    UI.closeAll();
    this.active = true;
    this.lastScrollTop = 0;
    sfx('ui');
    UI.openPanel('reliquary', 'The Reliquary', (b) => this.render(b), { onClose: () => { this.active = false; UI.closePanel('inventory'); }, cls: 'reliquary-panel' });
    UI.openPanel('inventory', 'Inventory', renderInventory, { cls: 'inventory-panel' });
  },
  refresh() {
    if (!this.active) return;
    const p = UI.panels?.get('reliquary');
    if (p) this.render(p.body);
  },
  /** Bag/GemBag slot -> the open vault tab. */
  store(idx, where = 'bag') {
    const c = G.char, container = where === 'gemBag' && c.gemBag ? c.gemBag : c.bag;
    const it = container[idx], r = reliquary();
    if (!it || this.tab >= openTabs()) return false;
    if (it.locked) { UI.log('Unlock it first (its panel in the inventory).', '#ffd860'); sfx('error'); return false; }
    const t = r.tabs[this.tab];
    if (it.type === 'gem') {
      const same = t.find((b) => b && b.type === 'gem' && b.gem === it.gem && b.tier === it.tier);
      if (same) {
        same.count = (same.count || 1) + (it.count || 1);
        container[idx] = null;
        saveReliquary(); sfx('pickup'); UI.selected = null; changed(); this.refresh(); return true;
      }
    }
    const i = t.findIndex((b) => !b);
    if (i < 0) { UI.log(`Vault ${ROMAN[this.tab]} is full.`, '#ff8080'); sfx('error'); return false; }
    t[i] = it; container[idx] = null;
    saveReliquary(); sfx('pickup'); UI.selected = null; changed(); this.refresh();
    return true;
  },
  /** Vault slot -> bag. */
  take(idx, tab = this.tab) {
    const c = G.char, r = reliquary(), it = r.tabs[tab][idx];
    if (!it) return false;
    if (!addToBag(c, it)) { UI.log('Inventory full.', '#ff8080'); sfx('error'); return false; }
    r.tabs[tab][idx] = null;
    if (this.tab === tab && this.selected === idx) this.selected = null;
    saveReliquary(); sfx('pickup'); changed(); this.refresh();
    return true;
  },
  /** Withdraw every item from the open vault tab that fits into the current hero's inventory. */
  withdrawAll() {
    const c = G.char, r = reliquary(), t = r?.tabs?.[this.tab];
    if (!c || !Array.isArray(t) || this.tab >= openTabs()) return;
    let moved = 0, full = false;
    for (let i = 0; i < t.length; i++) {
      const it = t[i];
      if (!it) continue;
      if (!addToBag(c, it)) { full = true; continue; }
      t[i] = null;
      moved++;
    }
    if (moved) {
      saveReliquary(); this.selected = null; UI.selected = null; sfx('pickup'); changed(); this.refresh();
      UI.log(`Withdrew ${moved} item${moved === 1 ? '' : 's'} from Vault ${ROMAN[this.tab]}${full ? '; inventory is full' : ''}.`, full ? '#ff8080' : '#80ff80');
    } else if (full) {
      UI.log('Inventory and Gem Bag are full.', '#ff8080'); sfx('error');
    } else {
      UI.log(`Vault ${ROMAN[this.tab]} is empty.`); sfx('ui');
    }
  },
  /** Move items from inventory to the current vault tab. */
  stashAll(where = 'all') {
    const c = G.char;
    if (!c || this.tab >= openTabs()) return;
    const r = reliquary();
    const t = r.tabs[this.tab];
    if (!Array.isArray(t)) return;

    let moved = 0, full = false;
    const moveFrom = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (!it || it.locked) continue;
        if (it.type === 'gem') {
          const same = t.find((b) => b && b.type === 'gem' && b.gem === it.gem && b.tier === it.tier);
          if (same) {
            same.count = (same.count || 1) + (it.count || 1);
            arr[i] = null;
            moved++;
            continue;
          }
        }
        const emptyIdx = t.findIndex((b) => !b);
        if (emptyIdx < 0) { full = true; continue; }
        t[emptyIdx] = it;
        arr[i] = null;
        moved++;
      }
    };

    if (where === 'gemBag') {
      moveFrom(c.gemBag);
    } else if (where === 'bag') {
      moveFrom(c.bag);
    } else {
      moveFrom(c.bag);
      if (where === 'all') moveFrom(c.gemBag);
      else if (!full && moved === 0 && Array.isArray(c.gemBag)) moveFrom(c.gemBag);
    }

    if (moved > 0) {
      saveReliquary();
      sfx('pickup');
      this.selected = null;
      UI.selected = null;
      changed();
      this.refresh();
      if (full) {
        UI.log(`Stored ${moved} item${moved > 1 ? 's' : ''}. Vault ${ROMAN[this.tab]} is full.`, '#ff8080');
      } else {
        UI.log(`Stored ${moved} item${moved > 1 ? 's' : ''} in Vault ${ROMAN[this.tab]}.`, '#80ff80');
      }
    } else if (full) {
      UI.log(`Vault ${ROMAN[this.tab]} is full.`, '#ff8080');
      sfx('error');
    } else {
      const sources = where === 'gemBag' ? [c.gemBag] : where === 'bag' ? [c.bag] : [c.bag, c.gemBag];
      const hasLocked = sources.some((source) => Array.isArray(source) && source.some((it) => it && it.locked));
      if (hasLocked) {
        UI.log('All items in inventory are locked.', '#ffd860');
      } else {
        UI.log('No items in inventory to store.');
      }
      sfx('ui');
    }
  },
  render(body) {
    const r = reliquary(), n = openTabs(), prog = codexProgress(), c = G.char;
    const prevGridScroll = body.querySelector('.rel-grid')?.scrollTop ?? this.lastScrollTop ?? 0;
    const prevBodyScroll = body.scrollTop;
    body.innerHTML = '';
    const tabs = el('div', 'rel-tabs');
    for (let i = 0; i <= VAULT_TABS; i++) {
      const codex = i === VAULT_TABS, locked = !codex && i >= n;
      const b = el('button', 'tab' + (this.tab === i ? ' active' : '') + (locked ? ' locked' : ''), codex ? 'Codex' : `${locked ? '🔒 ' : ''}Vault ${ROMAN[i]}`);
      b.title = locked ? UNLOCK[i] : '';
      b.onclick = () => { this.tab = i; this.selected = null; this.query = ''; this.lastScrollTop = 0; sfx('ui'); UI.selected = null; this.render(body); };
      tabs.appendChild(b);
    }
    body.appendChild(tabs);
    this.renderGoldTransfer(body, c, r);
    if (this.tab === VAULT_TABS) {
      this.renderCodex(body, prog);
      if (prevBodyScroll > 0) {
        body.scrollTop = prevBodyScroll;
        requestAnimationFrame(() => { if (body && prevBodyScroll > 0) body.scrollTop = prevBodyScroll; });
      }
      return;
    }
    if (this.tab >= n) { body.appendChild(el('div', 'dim rel-locked', `Vault ${ROMAN[this.tab]} is sealed. ${UNLOCK[this.tab]}.`)); return; }
    const t = r.tabs[this.tab];
    const rows = reliquaryTabRows(this.tab);
    const noteRow = el('div', 'row rel-header-row', `<span class="dim rel-note">Shared by all your heroes · Vault ${ROMAN[this.tab]}: <strong>${t.filter(Boolean).length} / ${t.length}</strong> (${rows} rows)</span>`);
    const headActions = el('div', 'rel-header-actions', '');
    headActions.style.display = 'flex';
    headActions.style.gap = '6px';
    headActions.style.alignItems = 'center';
    headActions.style.flexWrap = 'wrap';
    headActions.style.justifyContent = 'flex-end';

    const stashAllBtn = el('button', 'btn small', 'Deposit All');
    stashAllBtn.title = `Stash all unlocked items from inventory into Vault ${ROMAN[this.tab]}`;
    stashAllBtn.onclick = () => { sfx('ui'); this.stashAll('all'); };
    headActions.appendChild(stashAllBtn);
    const withdrawAllBtn = el('button', 'btn small', 'Withdraw All');
    withdrawAllBtn.title = `Move all items that fit from Vault ${ROMAN[this.tab]} into your inventory`;
    withdrawAllBtn.onclick = () => { sfx('ui'); this.withdrawAll(); };
    headActions.appendChild(withdrawAllBtn);

    for (const [by, label] of [['type', 'Sort by type'], ['rarity', 'Sort by equipment tier']]) {
      const b = el('button', 'btn small', label);
      b.onclick = () => { sortVault(this.tab, by); this.selected = null; sfx('ui'); UI.selected = null; this.refresh(); };
      headActions.appendChild(b);
    }

    if (rows < RELIQUARY_MAX_ROWS) {
      const cost = nextReliquaryRowCost(this.tab);
      const unlocked = storageExpansionUnlocked();
      const can = canBuyReliquaryRow(this.tab, c);
      const buyRowBtn = el('button', 'btn small' + (can ? '' : ' poor'), unlocked ? `+ Row (<span style="color:#ffd860" aria-hidden="true">◉</span> ${fmtInt(cost)} gold)` : '+ Row (Endgame only)');
      buyRowBtn.title = unlocked ? `Add 1 row (12 slots) to Vault ${ROMAN[this.tab]} for ${fmtInt(cost)} gold` : 'Reliquary expansions unlock after Velscour is defeated.';
      buyRowBtn.onclick = () => {
        sfx('ui');
        if (!storageExpansionUnlocked()) {
          UI.log('Reliquary expansions unlock after Velscour is defeated.', '#ffb85c');
          return;
        }
        if (!canBuyReliquaryRow(this.tab, c)) {
          UI.log(`You need ${fmtInt(cost)} gold to expand this Reliquary tab.`, '#ff8080');
          return;
        }
        UI.dialog({
          title: `Expand Vault ${ROMAN[this.tab]} (${rows + 1} of ${RELIQUARY_MAX_ROWS})`,
          html: `<p>Add 12 vault slots (row ${rows + 1}) to Vault Tab ${ROMAN[this.tab]} for <b style="color:#ffd860"><span aria-hidden="true">◉</span> ${fmtInt(cost)} gold</b>?</p>`,
          buttons: [
            { label: 'Cancel' },
            { label: `Buy for ${fmtInt(cost)} gold`, cls: 'red', fn: () => {
              if (buyReliquaryRow(this.tab, c, cost)) {
                changed();
                this.render(body);
              }
            }},
          ],
        });
      };
      headActions.appendChild(buyRowBtn);
    }
    noteRow.appendChild(headActions);
    body.appendChild(noteRow);
    const search = el('input', 'storage-search rel-search');
    search.type = 'search'; search.placeholder = 'Search this vault'; search.value = this.query;
    body.appendChild(search);
    const transfer = el('div', 'storage-dropzone', 'Drop a backpack item here to store it · Tap a stored item to inspect it');
    droppable(transfer, (data) => data.type === 'item' && (data.where === 'bag' || data.where === 'gemBag') ? this.store(data.idx, data.where) : false, (data) => data.type === 'item' && (data.where === 'bag' || data.where === 'gemBag'));
    body.appendChild(transfer);
    const grid = el('div', 'bag rel-grid');
    grid.addEventListener('scroll', () => { this.lastScrollTop = grid.scrollTop; }, { passive: true });
    t.forEach((it, i) => {
      const d = el('div', 'bslot ' + rarityClass(it));
      if (this.selected === i) d.classList.add('sel');
      d.dataset.name = it ? itemName(it).toLowerCase() : '';
      if (it) d.appendChild(itemCell(it));
      draggable(d, { key: 'vault:' + i, data: () => (t[i] ? { type: 'vault', idx: i, tab: this.tab } : null), icon: () => d.querySelector('img') && d.querySelector('img').src, onClick: () => { if (t[i]) { this.selected = i; this.render(body); } }, onRight: () => this.take(i), onDouble: () => this.take(i) });
      droppable(d, (data) => (data.type === 'item' && (data.where === 'bag' || data.where === 'gemBag') ? this.store(data.idx, data.where) : false), (data) => data.type === 'item' && (data.where === 'bag' || data.where === 'gemBag'));
      if (it) UI.tip(d, () => {
        const cur = t[i];
        if (!cur) return '';
        const acts = [{ label: 'Take', fn: () => this.take(i) }];
        return { ...itemGearTip(cur, { hint: 'Right-click or double-tap to take', actions: acts }), actions: acts };
      });
      grid.appendChild(d);
    });
    body.appendChild(grid);
    const selected = t[this.selected];
    let detail;
    if (selected) {
      detail = el('div', 'storage-detail', itemTooltip(selected));
      const take = el('button', 'btn small', 'Take to backpack');
      take.onclick = () => this.take(this.selected);
      detail.appendChild(take);
      body.appendChild(detail);
    }
    const applyFilter = () => {
      for (const cell of grid.children) cell.hidden = !!this.query && !cell.dataset.name.includes(this.query);
      grid.classList.toggle('filtered', !!this.query);
      if (detail) detail.hidden = !!this.query && !itemName(selected).toLowerCase().includes(this.query);
    };
    search.oninput = () => { this.query = search.value.trim().toLowerCase(); applyFilter(); };
    applyFilter();
    if (prevGridScroll > 0) {
      grid.scrollTop = prevGridScroll;
      requestAnimationFrame(() => { if (grid && prevGridScroll > 0) grid.scrollTop = prevGridScroll; });
    }
    if (prevBodyScroll > 0) {
      body.scrollTop = prevBodyScroll;
      requestAnimationFrame(() => { if (body && prevBodyScroll > 0) body.scrollTop = prevBodyScroll; });
    }
  },
  renderGoldTransfer(body, character, vault) {
    const section = el('section', 'rel-gold-transfer');
    const balances = el('div', 'rel-gold-balances');
    balances.appendChild(el('span', '', `Your gold <b>${fmtInt(character?.gold || 0)}</b>`));
    balances.appendChild(el('span', '', `Shared gold <b>${fmtInt(vault.gold || 0)}</b>`));
    section.appendChild(balances);

    const controls = el('div', 'rel-gold-controls');
    const amount = el('input', 'rel-gold-amount');
    amount.type = 'number'; amount.min = '1'; amount.step = '1'; amount.inputMode = 'numeric';
    amount.placeholder = 'Amount'; amount.setAttribute('aria-label', 'Gold transfer amount');
    amount.max = String(MAX_RELIQUARY_GOLD);
    controls.appendChild(amount);

    const runTransfer = (direction, value) => {
      if (!character) return;
      const result = transferReliquaryGold(character, direction, value, writeSave);
      if (!result.ok) {
        const messages = {
          invalid: 'Enter a valid positive whole-gold amount.',
          'insufficient-character': 'You do not have enough gold to deposit that amount.',
          'insufficient-reliquary': 'The Reliquary does not hold enough gold for that withdrawal.',
          overflow: 'That transfer would exceed the safe gold limit.',
          pending: 'A previous gold transfer is being recovered. Try again after saving or reloading.',
          storage: 'The transfer could not be started because storage is unavailable.',
        };
        UI.log(messages[result.reason] || 'The gold transfer could not be completed.', '#ff8080');
        sfx('error');
        return;
      }
      sfx('pickup');
      changed();
      this.render(body);
      if (!result.persisted) UI.log('Gold moved. Storage could not confirm both saves; the recorded transfer will be recovered on load.', '#ffb85c');
    };
    const button = (label, direction, all = false) => {
      const value = all
        ? direction === 'deposit' ? character?.gold : vault.gold
        : null;
      const b = el('button', 'btn small', label);
      b.disabled = !character || (all && (!Number.isSafeInteger(value) || value <= 0)) ||
        (all && direction === 'deposit' && vault.gold + value > MAX_RELIQUARY_GOLD) ||
        (all && direction === 'withdraw' && character.gold + value > MAX_RELIQUARY_GOLD);
      b.onclick = () => {
        const n = all ? value : Number(amount.value);
        runTransfer(direction, n);
      };
      controls.appendChild(b);
      return b;
    };
    button('Deposit', 'deposit');
    button('Withdraw', 'withdraw');
    button('Deposit All', 'deposit', true);
    button('Withdraw All', 'withdraw', true);
    section.appendChild(controls);
    body.appendChild(section);
  },
  renderCodex(body, prog) {
    const r = reliquary();
    const title = codexTitle();
    body.appendChild(el('div', 'rel-note', `<b style="color:#ffe2a0">Codex ${prog.pct}%</b> <span class="dim">· ${prog.have} of ${prog.total} found by your heroes${title ? ` · <b style="color:#ffd700">${title}</b>` : ''}</span>`));
    const classControls = el('div', 'row rel-header-row');
    const classSearch = el('input', 'input'); classSearch.type = 'search'; classSearch.placeholder = 'Search Class Relic ability'; classSearch.value = this.query || '';
    const classFilter = el('select', 'input');
    classFilter.appendChild(new Option('All Classes', 'all'));
    for (const [id, entry] of Object.entries(CLASSES)) classFilter.appendChild(new Option(entry.name, id));
    classFilter.value = this.classRelicClass || 'all';
    classControls.append(classSearch, classFilter); body.appendChild(classControls);
    const all = codexEntries();
    for (const k of ['h', 'c', 'g', 's']) {
      const [name, col] = KIND[k], list = all.filter((e) => e.kind === k);
      body.appendChild(el('div', 'rel-sec', `<b style="color:${col}">${name}</b> <span class="dim">${prog.by[k]} / ${list.length} discovered</span>`));
      const grid = el('div', 'rel-codex'); if (k === 'h') grid.dataset.classRelicGrid = 'true';
      for (const e of list) {
        const record = r.codex[e.key], got = !!record;
        const col = e.kind === 'c' && got ? EQUIPMENT_TIERS[covenantCodexTier(record)]?.color || KIND.c[1] : KIND[k][1];
        const d = el('div', 'bslot codex-cell' + (got ? ' got' : '')); d.dataset.key = e.key; d.dataset.name = `${e.name} ${CLASSES[e.classId]?.name || ''}`.toLowerCase(); if (e.classId) d.dataset.classId = e.classId;
        d.style.setProperty('--kc', col);
        const src = e.kind === 'g' ? null : entryIcon(e);
        if (src) { const img = new Image(); img.src = src; img.draggable = false; d.appendChild(img); }
        else d.appendChild(el('span', 'codex-glyph', escapeHtml(e.name.split(' ').map((w) => w[0]).join('').slice(0, 2))));
        UI.tip(d, () => codexTip(e, record));
        grid.appendChild(d);
      }
      body.appendChild(grid);
    }
    const applyClassFilters = () => { for (const cell of body.querySelectorAll('[data-class-relic-grid="true"] .codex-cell')) cell.hidden = (!!classSearch.value && !cell.dataset.name.includes(classSearch.value.toLowerCase())) || (classFilter.value !== 'all' && cell.dataset.classId !== classFilter.value); };
    classSearch.oninput = applyClassFilters; classFilter.onchange = applyClassFilters; applyClassFilters();
    let m = '<div class="tt-sep"></div><div style="color:#ffe2a0;font-family:var(--font-head)">Collector\'s rewards (all heroes)</div><div class="dim rel-miles">';
    m += MILESTONES.map((x) => `${prog.pct >= x.pct ? '✔' : '✗'} ${x.pct}%: ${escapeHtml(x.text)}`).join(' · ');
    body.appendChild(el('div', '', m + '</div>'));
  },
};

function codexTip(e, record) {
  const got = !!record;
  const col = e.kind === 'c' && got ? EQUIPMENT_TIERS[covenantCodexTier(record)]?.color || KIND.c[1] : KIND[e.kind][1];
  let h = `<div class="tt-name" style="color:${got ? col : '#8a8070'}">${got ? escapeHtml(e.name) : 'Undiscovered'}</div>`;
  if (e.kind === 'h') h += `<div class="tt-base">${escapeHtml(CLASS_RELIC_TYPES[e.classId]?.name || 'Class Relic')} · ${escapeHtml(CLASSES[e.classId]?.name || e.classId)}</div><div class="dim">${escapeHtml(CLASS_RELIC_EFFECTS[e.effectId]?.desc?.replace('{0}', '25') || '')}</div>`;
  if (e.kind === 'c') h += `<div class="tt-base"${got ? ` style="color:${col}"` : ''}>Covenant · ${SLOT_NAMES[e.slot]} · ${escapeHtml(COVENANT_BY_ID[e.set].name)}${got ? ` · ${EQUIPMENT_TIERS[covenantCodexTier(record)].name}` : ''}</div>`;
  if (e.kind === 's') h += `<div class="tt-base">Sigil Stone · Rank ${e.rank + 1} · from Depth ${sigilMinDepth(e.rank)} onward</div>`;
  if (e.kind === 'g') {
    h += `<div class="tt-base">Glyphword · ${e.slots.map((s) => SLOT_NAMES[s]).join(' or ')} · ${e.sig.length} sockets</div>`;
    h += `<div style="color:${col}">'${e.sig.map((r) => SIGILS[r].name).join(' · ')}'</div>`;
    h += '<div class="dim">These legacy recipes require 2–6 Tier 1 sockets, while the approved Tier 1 maximum is 1. They cannot currently be crafted; the recipe progression needs a separate design decision.</div>';
  }
  if (!got && e.kind !== 'g') h += '<div class="dim">Not yet found by any of your heroes.</div>';
  if (got && e.kind === 'h') h += '<div class="dim">Discovered by acquiring this Class Relic. Relics can be stored or transferred like other equipment.</div>';
  return h;
}

/** Inventory drop of a vault item onto the bag. */
export function takeFromVault(data) { return Reliquary.take(data.idx, data.tab); }
export { GLYPHWORDS, noteFind };
