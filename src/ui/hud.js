// In-game HUD built on top of the provided skill-bar art.
import { effects, particles } from '../gfx/vfx.js';
import { G } from '../state.js';
import { el, fmt, fmtInt, fmtDmg, escapeHtml, clamp, drawFiltered } from '../core/util.js';
import { shownDmg, heroDmgLevel } from '../data/depth.js';
import { sfx } from '../core/audio.js';
import { A, classSprite, potionIcon, potionArtworkRevision } from '../core/assets.js';
import { UI, $, droppable } from './ui.js';
import { skillIconURL, buffIconURL } from './icons.js';
import { CLASSES } from '../data/classes.js';
import { applyManaTexture } from './mana-pool-texture.mjs';
import { applyLiquidMeterTexture } from './liquid-meter-texture.mjs';
import { enemyResourcePools } from './enemy-resources.mjs';
import { ACTION_BAR_ASSETS, actionBarLayout, actionBarSvg } from './actionbar-theme.mjs';
import { potionDescription, potionName } from '../data/items.js';
import { highestAvailablePotionRank } from '../game/potionpurchase.js';
import { SKILLS, effLevel, manaCost, rageCost, whirlwindRageCost, cooldown, CLASS_SKILLS } from '../data/skills.js';
import { xpToNext } from '../game/player.js';
import { drawMinimap } from '../game/render.js';
import { assign, SLOT_LABELS, skillBriefTip } from './skills.js';
import { pickTaunt } from '../data/taunts.js';
import { isPlayerTargetable } from '../game/targeting.js';
import { enemyImage } from '../core/enemyart.js';
import { pixelSprite } from '../gfx/pixelart.js';
import { ELITE_AFFIXES } from '../data/enemies.js';
import { DUNGEON_AFFIX_BY_ID } from '../data/dungeonaffixes.js';
import { dungeonAffixIconURL } from './dungeonaffixicons.js';
import { appendEnemyHistory, createEnemyHistorySaveQueue, loadEnemyHistory } from './enemyhistory.js';
import { profileEnd, profileRecord, profileStart } from '../core/perfdiagnostics.js';
import { BOSS_HEALTH_LAYOUT, HEALTH_BAR_CLASSES, bossFrameTrackBounds, drawHealthBarFrame, healthBarClass, healthBarSettings, healthBarSummaryText, healthBarValueText, healthBarVisible, healthBarAffixText, healthBarStatusText, preloadHealthBarArt } from './healthbars.mjs';
import { endgameRunProgress } from '../game/endgame-run.js';
import { syncTargetPanelVisibility } from './hud-visibility.mjs';
import { setEnvironmentAffixAlignment } from './environment-affix-alignment.mjs';

preloadHealthBarArt();
function redrawTargetHealthBarFrame() {
  const bar = $('#boss-bar'), canvas = $('#boss-frame');
  if (!bar || !canvas || bar.classList.contains('hidden')) return;
  const cls = HEALTH_BAR_CLASSES.find((entry) => entry.id === bar.dataset.healthbarClass);
  const rootRect = bar.getBoundingClientRect();
  if (!cls || !rootRect.width || !rootRect.height) return;
  if (cls.id === 'boss') {
    // The frame is nine-sliced by its rendered height, so its inner aperture
    // cannot be represented by fixed percentages of the outer bar width.
    // Derive the DOM track from the same source-art bounds as the canvas preview.
    const emblemSize = Math.min(rootRect.width * BOSS_HEALTH_LAYOUT.emblemWidth, rootRect.height * BOSS_HEALTH_LAYOUT.emblemHeight);
    const emblemRight = rootRect.width * BOSS_HEALTH_LAYOUT.emblemCenterX + emblemSize / 2;
    const frameBounds = bossFrameTrackBounds(rootRect.width, rootRect.height * BOSS_HEALTH_LAYOUT.frameHeight, emblemRight);
    bar.style.setProperty('--hb-boss-track-left', `${frameBounds.left}px`);
    bar.style.setProperty('--hb-boss-track-right', `${rootRect.width - frameBounds.right}px`);
    // Center title and rank text over the rendered health track, including
    // classic/no-frame layouts and any changes to the emblem's available area.
    const trackStyle = getComputedStyle($('#boss-track'));
    bar.style.setProperty('--hb-boss-name-left', trackStyle.left);
    bar.style.setProperty('--hb-boss-name-right', trackStyle.right);
  }
  if (bar.classList.contains('classic') || bar.classList.contains('no-frame')) return;
  const rect = canvas.getBoundingClientRect(), dpr = Math.max(1, Number(G.dpr) || 1);
  if (!rect.width || !rect.height) return;
  const width = Math.ceil(rect.width * dpr), height = Math.ceil(rect.height * dpr);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, rect.width, rect.height);
  drawHealthBarFrame(ctx, cls, 0, 0, rect.width, rect.height, 'target');
}
if (typeof document !== 'undefined') document.addEventListener('healthbarartready', redrawTargetHealthBarFrame);

const TAUNT_KEY = 'velscour_taunts_v1'; // Velscour's level-up deck: the last mood and the lines already shown
import { Meter } from '../game/dpsmeter.js';
import { heroDamage } from '../game/heroDamage.js';
import { madnessReady, madnessOn, unleashMadness } from '../game/mayhem.js';
import { smiteReady, smiteArmed, toggleSmite, getUltimate } from '../game/smite.js';
import { hearthReady, hearthChanneling, hearthOf, hearthSecondsLeft, useHearth } from '../game/hearth.js';
import { defianceText } from '../game/defiance.js';
import { capXp } from '../game/marks.js';
import { CharacterPortrait } from './characterportrait.js';
import { effectRemainingSeconds, formatEffectDuration, potionRegenBuffs } from './buff-state.mjs';
import { getKeyBinding, keyBindingLabel, keyBindingConflict } from '../core/input.js';
import { GAME_BUILD_ID } from '../data/build-version.js';
import { MENU_BUTTONS } from './menu-button-config.js';
import { bindLegacyGameEvents, initLegacy } from '../game/legacy.mjs';
import { initLegacyUI } from './legacy.mjs';
import { IMP_SPRITE_PATH, TREASURE_IMPS } from '../data/treasureimps.js';

const POTIONS = ['hp', 'mp', 'rejuv', 'fury'];
const potionSlotLabel = (kind) => ({ hp: 'Health Potion', mp: 'Mana Potion', rejuv: 'Rejuvenation Potion', fury: 'Elixir of Fury' })[kind] || 'Potion';
const MENU_PANEL_BY_ACTION = Object.freeze({ character: 'character', inventory: 'inventory', skills: 'tree', talents: 'talents', quest: 'quest', achievements: 'legacy' });
function setSpecialIconAvailability(button, canActivate, charged = canActivate) {
  if (!button) return;
  // The icon communicates charge/cooldown only. Location restrictions remain
  // on the ready class and the ability's own activation guard.
  const state = charged ? 'available' : 'unavailable';
  if (button.dataset.iconState !== state) button.dataset.iconState = state;
  button.classList.toggle('ready', canActivate);
}
let menuTipTimer = 0;
function menuTooltip(button, item) {
  const code = item.shortcutAction ? getKeyBinding(item.shortcutAction) : null;
  const key = code ? keyBindingLabel(code) : item.shortcut;
  const shortcut = key ? `<small>Key ${escapeHtml(key)}</small>` : '';
  const conflict = item.shortcutAction && keyBindingConflict(item.shortcutAction);
  const conflictNote = conflict ? `<small class="menu-tip-conflict">${escapeHtml(key ? `Also assigned to ${conflict.label}` : `${keyBindingLabel(conflict.code)} is assigned to ${conflict.label}`)}</small>` : '';
  return `<b class="menu-tip-title">${escapeHtml(item.label)}</b><div>${escapeHtml(item.description)}</div>${shortcut}${conflictNote}`;
}
function bindMenuTooltip(button, item) {
  if (button.dataset.menuTooltipBound === 'true') return;
  button.dataset.menuTooltipBound = 'true';
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(menuTipTimer);
    menuTipTimer = setTimeout(() => {
      if (button.matches(':hover')) UI.showTip(menuTooltip(button, item), event.clientX, event.clientY, false, button, { key: `menu-button-${item.act}` });
    }, 900);
  });
  button.addEventListener('pointerleave', () => {
    clearTimeout(menuTipTimer); menuTipTimer = 0;
    if (UI.tipKey === `menu-button-${item.act}`) UI.hideTip();
  });
}
// HUD art index -> bar index (skills) or potion kind: LMB, 1-9 0 - =, potions, RMB.
const SLOT_MAP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 'hp', 'mp', 'rejuv', 'fury', 13];

/** [x, y, w, h] of a sprite's non-transparent pixels (monster sheets carry lots of padding), memoised per image. */
const boxes = new WeakMap(), sizeBox = new Map();
const pct = (v, total) => (v / total) * 100 + '%';
function opaqueBox(img) {
  let b = boxes.get(img);
  if (b) return b;
  b = [0, 0, img.width, img.height];
  try {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] < 24) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 >= x0) b = [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  } catch (e) { /* tainted or not ready: draw it whole */ }
  boxes.set(img, b);
  return b;
}

const RESISTANCE_LABELS = { phys: 'Physical', fire: 'Fire', cold: 'Cold', light: 'Lightning', poison: 'Poison', acid: 'Acid', arcane: 'Arcane', holy: 'Holy', shadow: 'Shadow', blood: 'Blood' };
export const HUD = {
  slots: [],
  last: {},
  portraitOrbFrames: null,
  enemyHistory: [],
  enemyHistoryLoaded: false,
  enemyHistoryIndex: -1,
  enemyHistoryReviewing: false,
  enemyHistoryImages: new Map(),
  ensureMenuButtons() {
    const root = $('#hud-buttons');
    if (!root) return;
    const current = [...root.children];
    const ordered = MENU_BUTTONS.map((item) => current.find((button) => button.dataset.act === item.act)).filter(Boolean);
    const intact = current.length === MENU_BUTTONS.length && ordered.length === MENU_BUTTONS.length && current.every((button, index) => button === ordered[index])
      && MENU_BUTTONS.every((item, index) => ordered[index].querySelector('img')?.getAttribute('src')?.split(/[?#]/, 1)[0] === `assets/ui/${item.icon}`
        && ordered[index].getAttribute('aria-label') === item.label && !ordered[index].hasAttribute('title'));
    if (!intact) {
      const buttons = MENU_BUTTONS.map((item) => {
        const duplicates = current.filter((button) => button.dataset.act === item.act);
        let button = duplicates.shift();
        for (const duplicate of duplicates) duplicate.remove();
        if (!button) button = document.createElement('button');
        button.className = 'hbtn'; button.type = 'button'; button.dataset.act = item.act;
        if (item.id) button.id = item.id; else button.removeAttribute('id');
        button.setAttribute('aria-label', item.label); button.removeAttribute('title');
        let icon = button.querySelector('img');
        if (!icon) { icon = document.createElement('img'); button.replaceChildren(icon); }
        icon.src = `assets/ui/${item.icon}?v=${encodeURIComponent(GAME_BUILD_ID)}`; icon.alt = item.alt; icon.draggable = false;
        let badge = button.querySelector('.badge');
        if (item.badge) {
          if (!badge) { badge = document.createElement('b'); badge.className = 'badge hidden'; button.appendChild(badge); }
          badge.id = item.badge;
        } else badge?.remove();
        root.appendChild(button);
        return button;
      });
      root.replaceChildren(...buttons);
    }
    for (const item of MENU_BUTTONS) {
      const button = root.querySelector(`.hbtn[data-act="${item.act}"]`);
      if (button) bindMenuTooltip(button, item);
    }
    if (root.dataset.menuActionBound !== 'true') {
      root.dataset.menuActionBound = 'true';
      root.addEventListener('click', (event) => {
        const button = event.target.closest('.hbtn[data-act]');
        if (!button || !root.contains(button)) return;
        sfx('ui'); G.game.hudAction(button.dataset.act);
      });
    }
  },
  menuButtonOrder() { return MENU_BUTTONS.map((item) => item.act); },
  syncMenuButtonStates() {
    const root = $('#hud-buttons'); if (!root) return;
    for (const [action, panel] of Object.entries(MENU_PANEL_BY_ACTION)) {
      const button = root.querySelector(`.hbtn[data-act="${action}"]`), active = UI.isOpen(panel);
      if (!button) continue;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    const configuration = root.querySelector('.hbtn[data-act="configuration"]');
    if (configuration) {
      const active = !!document.querySelector('.settings-dialog');
      configuration.classList.toggle('active', active);
      configuration.setAttribute('aria-pressed', String(active));
    }
  },
  init() {
    UI.hud = this;
    initLegacy();
    bindLegacyGameEvents();
    initLegacyUI();
    this.ensureMenuButtons();
    if (!this.enemyHistoryFlushBound) {
      this.enemyHistoryFlushBound = () => this.enemyHistorySaver?.flush();
      window.addEventListener('pagehide', this.enemyHistoryFlushBound);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.enemyHistoryFlushBound();
      });
    }
    CharacterPortrait.init($('#hud'));
    const sourceGeo = A.hudGeo;
    this.initFrames(sourceGeo);
    const buildQuery = `?v=${encodeURIComponent(GAME_BUILD_ID)}`;
    $('#life-orb-fill').src = `assets/ui/hud-orb-life.webp${buildQuery}`;
    $('#mana-orb-fill').src = `assets/ui/hud-orb-mana.webp${buildQuery}`;
    for (const id of ['life-orb-frame', 'mana-orb-frame']) $(`#${id}`).src = ACTION_BAR_ASSETS.orbBezel;
    document.documentElement.style.setProperty('--actionbar-slot-frame', `url("${ACTION_BAR_ASSETS.slotFrame}")`);
    document.documentElement.style.setProperty('--actionbar-slot-interior', `url("${ACTION_BAR_ASSETS.slotInterior}")`);
    document.documentElement.style.setProperty('--actionbar-xp-cap', `url("${ACTION_BAR_ASSETS.progressEndcap}")`);
    document.documentElement.style.setProperty('--actionbar-primordial', `url("${ACTION_BAR_ASSETS.primordialFrame}")`);
    const sharedGeo = { ring: sourceGeo.ring, buttons: sourceGeo.buttons };
    this.actionBarGeoStandard = { ...sourceGeo, ...actionBarLayout('standard', SLOT_MAP.length), ...sharedGeo };
    this.actionBarGeoCompact = { ...sourceGeo, ...actionBarLayout('compact', SLOT_MAP.length), ...sharedGeo };
    A.hudGeo = this.actionBarGeoStandard;
    const geo = this.actionBarGeoStandard;

    $('#madness-btn .special-icon')?.setAttribute('src', ACTION_BAR_ASSETS.specialMadness);
    $('#smite-btn .special-icon')?.setAttribute('src', ACTION_BAR_ASSETS.specialSmite);
    $('#hearth-btn .special-icon')?.setAttribute('src', ACTION_BAR_ASSETS.specialHearth);

    $('#madness-btn').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); unleashMadness(); });
    $('#smite-btn').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); toggleSmite(); });
    $('#smite-btn').removeAttribute('title');
    const ultTip = () => {
      const u = getUltimate(G.char?.classId);
      return `<b style="color:${u.color}">${escapeHtml(u.name)} (F)</b><div>${escapeHtml(u.desc)}</div><div class="dim">Fills from kills (champions, uniques and guardians count more). Press F or click to arm, then ${G.touch ? 'tap' : 'click'} where to strike.</div>`;
    };
    UI.tip($('#smite-btn'), ultTip);
    UI.tip($('#smite-track'), ultTip);
    $('#hearth-btn').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); useHearth(); });
    const toggleXpDetails = (e) => { e.stopPropagation(); $('#xp-text')?.classList.toggle('show-full'); };
    $('#xp-track')?.addEventListener('pointerdown', toggleXpDetails);
    $('#xp-text')?.addEventListener('pointerdown', toggleXpDetails);
    // tap / click the target window to blow it up (about 2.25x, capped to the screen); again to shrink it back
    $('#target-box').addEventListener('click', (e) => { e.stopPropagation(); this.tbBig = !this.tbBig; this.last.tbCls = null; this.updateTarget(); });
    this.ensureEnemyHistory();
    $('#tb-previous')?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sfx('ui'); this.navigateEnemyHistory(-1); });
    $('#tb-next')?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sfx('ui'); this.navigateEnemyHistory(1); });
    const wrap = $('#hud-slots');
    geo.slots.forEach((s, i) => {
      const map = SLOT_MAP[i];
      const d = el('div', 'slot');
      d.style.left = pct(s.x, geo.w); d.style.top = pct(s.y, geo.h);
      d.style.width = pct(s.w, geo.w); d.style.height = pct(s.h, geo.h);
      if (typeof map === 'string') { d.classList.add('potion-slot'); d.dataset.potion = map; }
      const icon = new Image(); icon.className = 'icon'; icon.draggable = false; icon.style.display = 'none';
      d.appendChild(icon);
      const shortcut = el('span', 'actionbar-shortcut-corner');
      shortcut.setAttribute('aria-hidden', 'true'); d.appendChild(shortcut);
      const nomana = el('div', 'nomana hidden');
      const cd = el('div', 'cd'); cd.style.height = '0%';
      const cdt = el('div', 'cdtext');
      const cnt = el('span', 'count');
      d.append(nomana, cd, cdt, cnt);
      const entry = { d, icon, cd, cdt, cnt, nomana, shortcut, map, last: {} };
      this.slots.push(entry);
      if (typeof map === 'string') {
        d.setAttribute('aria-label', potionSlotLabel(map));
        d.addEventListener('pointerdown', (e) => { e.stopPropagation(); G.player && G.player.usePotion(map); });
      } else {
        d.setAttribute('aria-label', `Skill slot ${SLOT_LABELS[map]}`);
        let pressT = 0, longT = null;
        d.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          if (e.pointerType !== 'mouse') {
            pressT = performance.now();
            longT = setTimeout(() => { longT = null; chooser(map); }, 550);
          }
        });
        d.addEventListener('pointerup', (e) => {
          if (e.pointerType === 'mouse') { if (e.button === 0) chooser(map); return; }
          if (longT) { clearTimeout(longT); longT = null; if (performance.now() - pressT < 550) G.controls && G.controls.useSlot(map); }
        });
        droppable(d, (data) => { assign(map, data.id); return true; }, (data) => data.type === 'skill');
      }
      UI.tip(d, () => slotTip(map));
      wrap.appendChild(d);
    });
    this.actionBarPanels = [];
    geo.slots.forEach((slot, index) => {
      const panelLabel = el('span', 'actionbar-shortcut-panel-label');
      const map = SLOT_MAP[index];
      panelLabel.dataset.slot = typeof map === 'string' ? map : SLOT_LABELS[map];
      panelLabel.setAttribute('aria-hidden', 'true');
      Object.assign(panelLabel.style, { left: pct(slot.x, geo.w), top: pct(geo.slotPanel.y, geo.h), width: pct(slot.w, geo.w), height: pct(geo.slotPanel.h, geo.h), backgroundImage: `url("${ACTION_BAR_ASSETS.keyPanel}")` });
      $('#hud-bar').appendChild(panelLabel);
      this.actionBarPanels[index] = panelLabel;
      this.slots[index].panelLabel = panelLabel;
    });
    const xp = geo.xp;
    if (geo.barTop) $('#hud-rail').style.top = pct(geo.barTop, geo.h);
    const xt = $('#xp-track');
    xt.style.left = pct(xp.x, geo.w); xt.style.width = pct(xp.w, geo.w); xt.style.top = pct(xp.y, geo.h); xt.style.height = pct(xp.h, geo.h);
    window.addEventListener('resize', () => this.layoutMobile());
    window.addEventListener('velscour:keybindings-changed', () => this.refreshActionBarKeybinds());
    window.addEventListener('velscour:actionbar-keybind-mode-changed', () => this.applyActionBarKeybindMode());
    this.layoutMobile();
    $('#minimap').addEventListener('click', () => { G.showAutomap = !G.showAutomap; });
    const spark = $('#hs-spark');
    // Render at the largest supported panel preset so the chart stays sharp when enlarged.
    spark.width = Math.round(210 * G.dpr * 1.4); spark.height = Math.round(25 * G.dpr * 1.4);
    UI.tip($('#hero-stats'), () => `<b style="color:#ffe2a0">Battle Ledger</b>
      <div><b>Attack</b>: the average hit of your main attack (left-click skill), crits included.</div>
      <div><b>DPS</b>: what your skill bar deals to one foe per second at your current stats: crits, attack and cast speed, cooldowns, mana and minions.</div>
      <div><b>Player Deaths</b> and <b>Total Monsters Killed</b>: this hero's lifetime counts.</div>`);
    UI.tip($('#damage-meter'), () => `<b style="color:#ffe2a0">Damage Meter</b>
      <div><b>Avg DPS · 30s</b>: the damage you and your minions really dealt over the last 30 seconds, divided by 30. The bars show each second.</div>`);
    this.applyVisibilitySettings();
  },

  /** Fit the complete ring inside a square editor boundary and center a circular map in its aperture. */
  initFrames(geo) {
    const r = geo.ring, wrap = $('#minimap-wrap');
    if (!r || !wrap) return;
    const h = r.hole, ring = $('#minimap-ring'), cvs = $('#minimap');
    ring.src = ACTION_BAR_ASSETS.orbBezel;
    const width = wrap.clientWidth || 210, height = wrap.clientHeight || width;
    const fitScale = Math.min(width / r.w, height / r.h);
    const scale = fitScale * (Number(r.frameScale) || 1), artW = r.w * scale, artH = r.h * scale;
    const artX = (width - artW) / 2, artY = (height - artH) / 2;
    ring.style.width = `${artW / width * 100}%`;
    ring.style.left = `${artX / width * 100}%`;
    ring.style.top = `${artY / height * 100}%`;
    ring.style.transform = 'none';
    const holeW = 2 * h.rx / r.w * artW, holeH = 2 * h.ry / r.h * artH;
    const diameter = Math.min(holeW, holeH);
    const left = artX + (h.cx - h.rx) / r.w * artW + (holeW - diameter) / 2;
    const top = artY + (h.cy - h.ry) / r.h * artH + (holeH - diameter) / 2;
    Object.assign(cvs.style, { left: `${left / width * 100}%`, top: `${top / height * 100}%`, width: `${diameter / width * 100}%`, height: `${diameter / height * 100}%` });
    cvs.width = 200; cvs.height = 200;
  },

  /** Orb shading and numbers over the bar art's orbs, in % of the bar (portrait places its own in px, so redo this after a rotation). */
  placeOrbs(geo) {
    const [lo, mo] = geo.orbs;
    const bar = $('#hud-bar').getBoundingClientRect(), hud = $('#hud');
    const place = (kind, group, o) => {
      const detached = group.parentElement === hud;
      const left = o.cx - 110, top = o.cy - o.r * 2 / 2, width = 220, height = o.r * 2;
      const sx = bar.width / geo.w, sy = bar.height / geo.h;
      Object.assign(group.style, {
        left: `${detached ? bar.left + left * sx : left / geo.w * 100}${detached ? 'px' : '%'}`,
        top: `${detached ? bar.top + top * sy : top / geo.h * 100}${detached ? 'px' : '%'}`,
        width: `${detached ? width * sx : width / geo.w * 100}${detached ? 'px' : '%'}`,
        height: `${detached ? height * sy : height / geo.h * 100}${detached ? 'px' : '%'}`,
      });
      const cover = group.querySelector('.orb-cover');
      Object.assign(cover.style, { left: '50%', top: '50%', width: `${(o.r * 2 / width) * 100}%`, height: `${(o.r * 2 / height) * 100}%` });
      const art = kind === 'life'
        ? { width:270, height:296, cx:154, cy:145.5, radius:92 }
        : { width:270, height:296, cx:115, cy:144, radius:91 };
      const fill = cover.querySelector('.hud-orb-fill'), diameter = art.radius * 2;
      if (fill) Object.assign(fill.style, {
        left: `${(art.radius - art.cx) / diameter * 100}%`,
        top: `${(art.radius - art.cy) / diameter * 100}%`,
        width: `${art.width / diameter * 100}%`, height: `${art.height / diameter * 100}%`,
      });
    };
    place('life', $('#life-orb-group'), lo); place('mana', $('#mana-orb-group'), mo);
    for (const [kind, orb] of [['life', lo], ['mana', mo]]) {
      const width = 220;
      const base = $(`#${kind}-orb-base`), frame = $(`#${kind}-orb-frame`);
      if (base) Object.assign(base.style, { left: pct(orb.cx - orb.r, geo.w), top: pct(orb.cy - orb.r, geo.h), width: pct(orb.r * 2, geo.w), height: pct(orb.r * 2, geo.h) });
      if (frame) Object.assign(frame.style, { left: pct(orb.cx - orb.frameR, geo.w), top: pct(orb.cy - orb.frameR, geo.h), width: pct(orb.frameR * 2, geo.w), height: pct(orb.frameR * 2, geo.h) });
      const text = $(`#${kind}-text`);
      text.style.fontSize = '';
    }
  },

  layoutMobile() {
    if (!A.hudGeo) return;
    const portrait = G.touch && innerHeight > innerWidth;
    // upright, the rift bar and the scenario objective join the left column's flow (the
    // column's height changes with the area name, target window and stats, so a fixed place gets run into);
    // otherwise they stand after the boss bar, in the centre column (css: #boss-bar ~)
    const rift = $('#rift-bar'), obj = $('#sand-objective');
    if (portrait && rift.parentElement !== $('#hud-top-left')) $('#hud-top-left').append(rift, obj);
    else if (!portrait && rift.parentElement === $('#hud-top-left')) $('#boss-bar').after(rift, obj);
    const compact = false; // The PC edition always uses the desktop HUD.
    const showPanels = G.settings.showActionBarKeybindPanels !== false;
    this.actionBarMode = showPanels ? 'standard' : 'compact';
    const geo = this.actionBarMode === 'standard' ? this.actionBarGeoStandard : this.actionBarGeoCompact;
    A.hudGeo = geo;
    document.documentElement.style.setProperty('--hud-k', String(geo.h / geo.w));
    this.actionBarTextureSource = actionBarSvg({ mode: this.actionBarMode, slotCount: SLOT_MAP.length });
    document.body.classList.toggle('compact-mobile-hud', compact);
    document.body.classList.toggle('actionbar-keybind-panels', showPanels);
    const hud = $('#hud'), img = $('#hud-img'), xp = $('#xp-track'), xpText = $('#xp-text'), rail = $('#hud-rail');
    hud.classList.toggle('compact-mobile', compact);
    img.src = this.actionBarTextureSource;
    rail.classList.toggle('hidden', compact);
    const bar = $('#hud-bar').getBoundingClientRect();
    if (compact) {
      img.style.display = 'none';
      if (!this.portraitOrbFrames) {
        const makeFrame = (name, src) => {
          const frame = new Image();
          frame.className = 'portrait-orb-frame mobile-orb-frame';
          frame.alt = '';
          frame.draggable = false;
          frame.src = src;
          frame.dataset.orb = name;
          const barEl = $('#hud-bar');
          const ref = $('#life-cover');
          if (ref && ref.parentNode === barEl) {
            barEl.insertBefore(frame, ref);
          } else {
            barEl.appendChild(frame);
          }
          return frame;
        };
        this.portraitOrbFrames = [
          makeFrame('life', `assets/ui/hud-orb-life.webp?v=${encodeURIComponent(GAME_BUILD_ID)}`),
          makeFrame('mana', `assets/ui/hud-orb-mana.webp?v=${encodeURIComponent(GAME_BUILD_ID)}`),
        ];
      }

      const potionSize = portrait ? 36 : 40;
      const potionGap = portrait ? 4 : 6;
      const potionRowW = potionSize * 4 + potionGap * 3;
      const x0 = (bar.width - potionRowW) / 2;

      const frameW = portrait ? 60 : 68;
      const scale = frameW / 270;
      const frameH = 296 * scale;
      const orbGap = portrait ? 4 : 8;

      const lifeFrameX = x0 - orbGap - frameW;
      const manaFrameX = x0 + potionRowW + orbGap;

      // Move potions up and position XP bar below them extending between the HP and MP orbs
      const xpTrackH = portrait ? 8 : 9;
      const bottomPadding = portrait ? 3 : 2;
      const xpTrackY = bar.height - xpTrackH - bottomPadding;
      const potionToXpGap = portrait ? 7 : 8;
      const potionY = xpTrackY - potionToXpGap - potionSize;

      // Vertically center the orbs to bracket both the potions and the XP bar
      const clusterCenterY = (potionY + xpTrackY + xpTrackH) / 2;
      const frameY = clusterCenterY - 145.5 * scale;

      // Extend XP bar between HP and MP orbs (tucking slightly under their outer decorative bezels)
      const tuck = portrait ? 4 : 6;
      const xpLeft = lifeFrameX + frameW - tuck;
      const xpRight = manaFrameX + tuck;
      const xpWidth = xpRight - xpLeft;

      if (xp) {
        Object.assign(xp.style, {
          left: `${xpLeft}px`,
          top: `${xpTrackY}px`,
          width: `${xpWidth}px`,
          height: `${xpTrackH}px`,
          transform: 'none',
          display: 'block',
        });
      }

      if (xpText) {
        Object.assign(xpText.style, {
          left: `${xpLeft}px`,
          top: `${xpTrackY}px`,
          width: `${xpWidth}px`,
          height: `${xpTrackH}px`,
          transform: 'none',
          display: 'flex',
          fontSize: portrait ? '8px' : '9px',
        });
      }

      // Keep gauge-box (Rage meter) floating cleanly above the potions
      // (portrait: the touch layout centres it above the skill tray instead, see TouchUI.placePortraitExtras)
      const gaugeBox = $('#gauge-box');
      if (gaugeBox) {
        gaugeBox.style.top = 'auto';
        gaugeBox.style.bottom = `${bar.height - potionY + 6}px`;
      }

      this.portraitOrbFrames[0].style.cssText = `display:block;left:${lifeFrameX}px;top:${frameY}px;width:${frameW}px;height:${frameH}px;`;
      this.portraitOrbFrames[1].style.cssText = `display:block;left:${manaFrameX}px;top:${frameY}px;width:${frameW}px;height:${frameH}px;`;

      const [lifeGeo, manaGeo] = A.hudGeo.orbs;
      const orbPos = [
        { frameX: lifeFrameX, cx: lifeGeo.cx, cy: lifeGeo.cy, r: lifeGeo.r },
        { frameX: manaFrameX, cx: manaGeo.cx - 1653, cy: manaGeo.cy, r: manaGeo.r },
      ];
      const placeOrb = (name, group, p) => {
        const cx = p.frameX + p.cx * scale;
        const cy = frameY + p.cy * scale;
        const diameter = p.r * 2 * scale;
        const detached = group.parentElement === hud;
        Object.assign(group.style, { left: `${detached ? bar.left + cx - 110 : cx - 110}px`, top: `${detached ? bar.top + cy - diameter / 2 : cy - diameter / 2}px`, width: '220px', height: `${diameter}px` });
        const cover = group.querySelector('.orb-cover');
        Object.assign(cover.style, { left: '50%', top: '50%', width: `${diameter}px`, height: `${diameter}px` });
        const text = $(`#${name}-text`);
        text.style.fontSize = portrait ? '9.5px' : '10.5px';
      };
      placeOrb('life', $('#life-orb-group'), orbPos[0]);
      placeOrb('mana', $('#mana-orb-group'), orbPos[1]);

      this.slots.forEach((s) => {
        const potion = typeof s.map === 'string';
        if (potion) s.icon.style.opacity = '1';
        s.d.classList.toggle('hidden', !potion);
        if (potion) {
          Object.assign(s.d.style, {
            left: `${x0 + POTIONS.indexOf(s.map) * (potionSize + potionGap)}px`,
            top: `${potionY}px`,
            width: `${potionSize}px`,
            height: `${potionSize}px`,
          });
        }
      });
    } else {
      img.style.display = '';
      img.src = this.actionBarTextureSource || 'assets/ui/hud.webp';
      if (this.portraitOrbFrames) {
        this.portraitOrbFrames.forEach((frame) => { frame.style.display = 'none'; });
      }
      this.placeOrbs(A.hudGeo);

      if (xp) {
        const g = A.hudGeo, xpGeometry = !showPanels && !G.touch ? (g.xpCompact || g.xp) : g.xp;
        Object.assign(xp.style, {
          left: pct(xpGeometry.x, g.w),
          top: pct(xpGeometry.y, g.h),
          width: pct(xpGeometry.w, g.w),
          height: pct(xpGeometry.h, g.h),
          transform: '',
          display: '',
        });
      }
      if (xpText) {
        xpText.removeAttribute('style');
        const textGeometry = !showPanels && !G.touch ? (A.hudGeo.xpCompact || A.hudGeo.xp) : A.hudGeo.xp;
        Object.assign(xpText.style, {
          top: pct(textGeometry.y, A.hudGeo.h),
          height: pct(textGeometry.h, A.hudGeo.h),
        });
      }
      const gaugeBox = $('#gauge-box');
      if (gaugeBox) {
        gaugeBox.style.top = '';
        gaugeBox.style.bottom = '';
      }
      const spec = $('#special-actions');
      if (spec) spec.removeAttribute('style');
      const madnessBtn = $('#madness-btn');
      if (madnessBtn) madnessBtn.removeAttribute('style');
      const smiteBtn = $('#smite-btn');
      if (smiteBtn) smiteBtn.removeAttribute('style');
      const hearthBtn = $('#hearth-btn');
      if (hearthBtn) hearthBtn.removeAttribute('style');

      this.slots.forEach((s) => {
        const potion = typeof s.map === 'string';
        if (potion) s.icon.style.opacity = '1';
        s.d.classList.remove('hidden');
        const g = A.hudGeo, m = SLOT_MAP.indexOf(s.map);
        const slot = g.slots[m];
        if (slot) {
          Object.assign(s.d.style, {
            left: `${(slot.x / g.w) * 100}%`,
            top: `${(slot.y / g.h) * 100}%`,
            width: `${(slot.w / g.w) * 100}%`,
            height: `${(slot.h / g.h) * 100}%`,
          });
          if (s.panelLabel && g.slotPanel) {
            Object.assign(s.panelLabel.style, { left: pct(slot.x, g.w), top: pct(g.slotPanel.y, g.h), width: pct(slot.w, g.w), height: pct(g.slotPanel.h, g.h) });
          }
          s.panelLabel?.classList.toggle('hidden', !showPanels || !g.slotPanel);
        }
      });
    }
    // In compact desktop mode, Customize UI owns the compact default anchor and any
    // saved user position. The standard-only globe-relative layout must not overwrite it.
    this.layoutSpecialActions(A.hudGeo);
    this.refreshActionBarKeybinds();
    if (G.player?.classId) this.refreshManaPoolTexture(G.player.classId);
  },

  layoutSpecialActions(geo) {
    const group = $('#special-actions');
    if (!group || !geo?.secondarySlots?.length) return;
    [...group.querySelectorAll('.special-btn')].forEach((button, index) => {
      const slot = geo.secondarySlots[index];
      if (!slot) { button.hidden = true; return; }
      button.hidden = false;
      Object.assign(button.style, {
        left: pct(slot.x, geo.w), top: pct(slot.y, geo.h),
        width: pct(slot.w, geo.w), height: pct(slot.h, geo.h),
      });
    });
  },

  refreshManaPoolTexture(classId) {
    const compact = $('#hud').classList.contains('compact-mobile');
    const image = compact ? this.portraitOrbFrames?.[1] : $('#mana-orb-fill');
    return applyManaTexture(image, `assets/ui/hud-orb-mana.webp?v=${encodeURIComponent(GAME_BUILD_ID)}`, classId);
  },

  applyActionBarKeybindMode() {
    if (!A.hudGeo) return;
    this.layoutMobile();
  },

  refreshActionBarKeybinds() {
    for (const entry of this.slots) {
      const { map, shortcut, panelLabel, d } = entry;
      let code = null, label = '';
      if (typeof map === 'string') {
        const action = ({ hp: 'healthPotion', mp: 'manaPotion', rejuv: 'rejuvenationPotion', fury: 'furyPotion' })[map];
        code = getKeyBinding(action); label = code ? keyBindingLabel(code) : '';
        d.setAttribute('aria-label', `${potionSlotLabel(map)} (${label || 'Unbound'})`);
      } else if (map === 0) label = 'LMB';
      else if (map === 13) label = 'RMB';
      else { code = getKeyBinding(`skill${map}`); label = code ? keyBindingLabel(code) : ''; }
      shortcut.textContent = label;
      shortcut.title = label ? `Shortcut: ${label}` : 'Unbound';
      if (panelLabel) panelLabel.textContent = label;
    }
  },

  refreshStatic() {
    const c = G.char;
    if (!c) return;
    for (const s of this.slots) {
      if (typeof s.map === 'string') {
        const held = Math.max(0, Number(c.potions?.[s.map]) || 0);
        const rank = highestAvailablePotionRank(c, s.map);
        const iconKey = `${s.map}|${rank}|${potionArtworkRevision()}`;
        if (held && s.last.icon !== iconKey) { s.icon.src = potionIcon({ hp: 'red', mp: 'blue', rejuv: 'purple', fury: 'orange' }[s.map], 64, rank).toDataURL(); s.last.icon = iconKey; }
        s.icon.style.display = held ? 'block' : 'none';
        s.icon.style.opacity = '1';
        continue;
      }
      const id = c.bar[s.map];
      if (s.last.icon !== id) {
        s.last.icon = id;
        if (id && SKILLS[id]) { s.icon.src = skillIconURL(SKILLS[id]); s.icon.style.display = 'block'; } else s.icon.style.display = 'none';
      }
    }
    const sp = $('#sp-badge'), stb = $('#stat-badge'), tb = $('#talent-badge');
    sp.textContent = c.skillPoints; sp.classList.toggle('hidden', !c.skillPoints);
    if (tb) {
      const talentPts = c.talentPoints || 0;
      tb.textContent = talentPts;
      tb.classList.toggle('hidden', !talentPts);
    }
    stb.textContent = c.statPoints; stb.classList.toggle('hidden', !c.statPoints);
  },

  update(dt) {
    this.ensureMenuButtons();
    this.syncMenuButtonStates();
    const p = G.player, c = G.char, w = G.world;
    if (!p || !c) return;
    CharacterPortrait.update();
    const set = (key, v, fn) => { if (this.last[key] !== v) { this.last[key] = v; fn(v); } };
    const lifeK = Math.round(clamp(1 - p.hp / p.maxHp, 0, 1) * 200) / 2;
    set('life', lifeK, (v) => { $('#life-cover .orb-empty').style.height = v + '%'; });
    set('mana', Math.round(clamp(1 - p.mana / p.maxMana, 0, 1) * 200) / 2, (v) => { $('#mana-cover .orb-empty').style.height = v + '%'; });
    set('manaPoolColorClass', p.classId, (classId) => {
      this.refreshManaPoolTexture(classId);
    });
    set('rageClass', p.classId === 'barbarian', v => { $('#barbarian-rage').classList.toggle('hidden', !v); });
    if (p.classId === 'barbarian') {
      set('rageAmount', Math.round(p.rage), v => { $('#barbarian-rage-fill').style.width = v + '%'; $('#barbarian-rage-text').textContent = `Rage ${v}%`; });
    }
    set('lt', `${fmt(Math.max(0, p.hp))}/${fmt(p.maxHp)}`, (v) => { $('#life-text').textContent = v; });
    set('mt', `${fmt(p.mana)}/${fmt(p.maxMana)}`, (v) => { $('#mana-text').textContent = v; });
    const ready = madnessReady(), on = madnessOn();
    const madCharged = (c.madness || 0) >= 1 && !(c.madT > 0);
    setSpecialIconAvailability($('#madness-btn'), ready, madCharged);
    const madPct = on ? clamp((c.madT || 0) / 30, 0, 1) : clamp(c.madness || 0, 0, 1);
    const madK = Math.round(madPct * 1000) / 10;
    set('mad', madK, (v) => {
      const ringFill = $('#madness-btn .ring-fill');
      if (ringFill) ringFill.style.strokeDashoffset = (100 * (1 - v / 100)).toFixed(1);
      const fill = $('#mad-fill');
      if (fill) fill.style.width = v + '%';
    });
    set('madst', ready ? 'full' : on ? 'on' : '', (v) => {
      const btn = $('#madness-btn');
      if (btn) {
        btn.classList.toggle('hidden', v !== 'full');
        btn.classList.toggle('active', v === 'on');
        btn.classList.toggle('charging', !v);
      }
      const madTrack = $('#mad-track');
      if (madTrack) {
        madTrack.classList.toggle('full', v === 'full');
        madTrack.classList.toggle('on', v === 'on');
      }
      const mad = $('#madness');
      if (mad) mad.className = v;
      if (v === 'full') {
        sfx('levelup', 0.4);
        if (btn) {
          btn.classList.remove('just-ready');
          void btn.offsetWidth;
          btn.classList.add('just-ready');
        }
        UI.log('MADNESS is full: press the MADNESS button (G) to unleash it.', '#ff6090');
      }
    });
    set('madt', on ? `${Math.ceil(c.madT)}s` : ready ? 'READY' : `${Math.floor(madPct * 100)}%`, (v) => {
      const st = $('#madness-btn .special-status');
      if (st) st.textContent = v;
      const madTxt = $('#mad-text');
      if (madTxt) madTxt.textContent = on ? `MADNESS ${Math.ceil(c.madT)}s` : ready ? 'Madness — ready' : `Madness ${Math.floor((c.madness || 0) * 100)}%`;
    });

    // CLASS ULTIMATE (game/smite.js): the round F button wears the class's ultimate
    const ult = getUltimate(c.classId);
    const sReady = smiteReady(), sArmed = smiteArmed();
    setSpecialIconAvailability($('#smite-btn'), sReady, (c.smite || 0) >= 1);
    const smitePct = clamp(c.smite || 0, 0, 1);
    set('ultCls', c.classId, (cls) => {
      const u = getUltimate(cls);
      const btn = $('#smite-btn');
      if (btn) {
        btn.setAttribute('aria-label', u.name);
        const ring = btn.querySelector('.ring-fill');
        if (ring) { ring.style.stroke = u.color; ring.style.filter = `drop-shadow(0 0 4px ${u.haloColor})`; }
      }
      const fill = $('#smite-fill'), track = $('#smite-track');
      if (fill) fill.style.background = `linear-gradient(90deg, ${u.haloColor}, ${u.color})`;
      if (track) track.style.borderColor = u.haloColor;
    });
    const smiteK = Math.round(smitePct * 1000) / 10;
    set('smite', smiteK, (v) => {
      const ringFill = $('#smite-btn .ring-fill');
      if (ringFill) ringFill.style.strokeDashoffset = (100 * (1 - v / 100)).toFixed(1);
      const fill = $('#smite-fill');
      if (fill) fill.style.width = v + '%';
    });
    set('smitest', sArmed ? 'armed' : sReady ? 'full' : '', (v) => {
      const btn = $('#smite-btn');
      if (btn) {
        btn.classList.toggle('hidden', !v);
        btn.classList.toggle('armed', v === 'armed');
        btn.classList.toggle('charging', !v);
      }
      const smiteTrack = $('#smite-track');
      if (smiteTrack) {
        smiteTrack.classList.toggle('full', v === 'full');
        smiteTrack.classList.toggle('armed', v === 'armed');
      }
      if (v === 'full' && btn) {
        btn.classList.remove('just-ready');
        void btn.offsetWidth;
        btn.classList.add('just-ready');
      }
    });
    set('smitet', sArmed ? 'AIM' : sReady ? 'READY' : `${Math.floor(smitePct * 100)}%`, (v) => {
      const st = $('#smite-btn .special-status');
      if (st) st.textContent = v;
      const smiteTxt = $('#smite-text');
      if (smiteTxt) smiteTxt.textContent = sArmed ? `${ult.name} — ${G.touch ? 'tap' : 'click'} the ground` : sReady ? `${ult.name} — ready` : `${ult.name} ${Math.floor((c.smite || 0) * 100)}%`;
    });
    if (G.canvas) G.canvas.classList.toggle('aiming', sArmed);
    // HEARTHSTONE (game/hearth.js): the round H button
    const hReady = hearthReady(), hChan = hearthChanneling(), hVal = hearthOf(c);
    const hAvailable = hReady && !hChan;
    setSpecialIconAvailability($('#hearth-btn'), hAvailable, hVal >= 1);
    set('hearth', Math.round(clamp(hVal, 0, 1) * 1000) / 10, (v) => {
      const ringFill = $('#hearth-btn .ring-fill');
      if (ringFill) ringFill.style.strokeDashoffset = (100 * (1 - v / 100)).toFixed(1);
      const fill = $('#hearth-fill');
      if (fill) fill.style.width = v + '%';
    });
    set('hearthst', hChan ? 'channeling' : hAvailable ? 'full' : '', (v) => {
      const btn = $('#hearth-btn');
      if (btn) {
        btn.classList.toggle('hidden', !v);
        btn.classList.toggle('active', v === 'channeling');
        btn.classList.toggle('charging', !v);
      }
      const track = $('#hearth-track');
      if (track) track.className = v;
    });
    const hSec = hearthSecondsLeft(c);
    set('heartht', hChan ? 'GO' : hAvailable ? 'READY' : hVal >= 1 ? 'TOWN' : `${Math.floor(hSec / 60)}:${String(hSec % 60).padStart(2, '0')}`, (v) => {
      const st = $('#hearth-btn .special-status');
      if (st) st.textContent = v;
      const txt = $('#hearth-text');
      if (txt) txt.textContent = hChan ? 'Hearth — hold still…' : hAvailable ? 'Hearth — ready' : hVal >= 1 ? 'Hearth — charged' : `Hearth ${v}`;
    });

    const mk = capXp(c), need = mk ? mk.need : xpToNext(c.level), xpNow = mk ? mk.xp : c.xp;   // at the cap: towards the next Infernal Mark
    set('xp', Math.round((xpNow / need) * 1000) / 10, (v) => { $('#xp-fill').style.width = v + '%'; });
    set('xpmk', !!mk, (v) => { $('#xp-fill').classList.toggle('mk-xp', v); });
    const clsName = (CLASSES[c.classId] && CLASSES[c.classId].name) || (p && p.cls && p.cls.name) || 'Hero';
    const xpPct = Math.floor(clamp((xpNow / (need || 1)), 0, 1) * 100);
    const shortText = mk ? `✦ Account Mark ${xpPct}% · ${fmtInt(mk.earned)} earned` : `Level ${c.level} ${clsName}`;
    const fullText = mk
      ? `✦ ${fmtInt(mk.earned)} account-wide experience Marks · ${fmtInt(xpNow)} / ${fmtInt(need)} XP · ${xpPct}% to the next Mark`
      : `Level ${c.level} ${clsName} · ${fmtInt(xpNow)} / ${fmtInt(need)} XP (${xpPct}%)`;
    set('xpt', `${shortText}|${fullText}`, () => {
      const elText = $('#xp-text');
      if (elText) {
        elText.innerHTML = `<span class="xp-text-short">${escapeHtml(shortText)}</span><span class="xp-text-full">${escapeHtml(fullText)}</span>`;
        elText.title = mk
          ? `Level 100 reached. ${fmtInt(xpNow)} of ${fmtInt(need)} shared account XP (${xpPct}%) toward the next Infernal Mark. Lifetime experience-earned Marks across this account: ${fmtInt(mk.earned)}. Any level-100 character can continue this progression.`
          : 'Experience toward the next character level.';
      }
    });
    for (const s of this.slots) {
      if (typeof s.map === 'string') {
        const n = c.potions[s.map] || 0;
        if (s.last.n !== n) { s.last.n = n; s.cnt.textContent = n > 0 ? n : ''; s.cnt.hidden = n <= 0; }
        s.d.style.opacity = '1';
        continue;
      }
      const id = c.bar[s.map];
      const sk = id && SKILLS[id];
      let cdK = 0, cdTxt = '', nm = false;
      if (sk) {
        const rem = p.cooldowns[id] || 0;
        const tot = cooldown(sk) * (1 - p.st.cdr / 100);
        if (rem > 0 && tot > 0) { cdK = Math.round((rem / tot) * 100); cdTxt = rem >= 1 ? Math.ceil(rem) + '' : ''; }
        const L = effLevel(p, sk);
        nm = L > 0 && (p.mana < manaCost(sk, L) || p.rage < rageCost(sk, L) ||
          (sk.classId === 'barbarian' && sk.kind === 'whirl' && p.rage < whirlwindRageCost(L)));
      }
      if (s.last.cd !== cdK) { s.last.cd = cdK; s.cd.style.height = cdK + '%'; }
      if (s.last.cdt !== cdTxt) { s.last.cdt = cdTxt; s.cdt.textContent = cdTxt; }
      if (s.last.nm !== nm) { s.last.nm = nm; s.nomana.classList.toggle('hidden', !nm); }
    }
    // The ornate top banner shows the awake boss first, then the current live target.
    const activeBoss = w && w.boss && !w.boss.dead && w.boss.awake ? w.boss
      : w?.endgameRun ? w.creatures.find((creature) => creature.endgameBossActive && !creature.dead) || null : null;
    const attackTarget = p.attackTarget && p.attackTarget.target;
    let ordinaryTarget = null;
    if (isPlayerTargetable(G.hover)) ordinaryTarget = G.hover;
    else if (isPlayerTargetable(attackTarget)) ordinaryTarget = attackTarget;
    else if (isPlayerTargetable(G.lastHit)) ordinaryTarget = G.lastHit;
    const barSettings = healthBarSettings();
    const targetedBoss = ordinaryTarget && healthBarClass(ordinaryTarget).id === 'boss' ? ordinaryTarget : null;
    const barTarget = activeBoss && healthBarVisible(activeBoss, 'target') ? activeBoss
      : targetedBoss && healthBarVisible(targetedBoss, 'target') ? targetedBoss : null;
    const barClass = barTarget === activeBoss ? HEALTH_BAR_CLASSES.find((entry) => entry.id === 'boss') : healthBarClass(barTarget);
    set('boss', barTarget ? `${barTarget.id}|${barClass.id}|${barSettings.theme}|${barSettings.target.width}|${barSettings.target.height}|${barSettings.target.opacity}|${barSettings.target.verticalOffset}|${barSettings.target.decorativeBorders}|${barSettings.target.smoothHealthDepletion}|${G.settings?.interfaceScale || 1}|${G.W}|${G.H}|${G.dpr}` : '', () => {
      const bar = $('#boss-bar'), visible = !!barTarget;
      bar.classList.toggle('hidden', !visible);
      for (const id of ['normal', 'champion', 'unique', 'boss', 'nemesis', 'imp', 'companion']) bar.classList.toggle(`healthbar-${id}`, visible && id === barClass.id);
      bar.dataset.healthbarClass = barClass.id;
      bar.classList.toggle('classic', barSettings.theme === 'classic');
      bar.classList.toggle('no-frame', !barSettings.target.decorativeBorders);
      bar.classList.toggle('healthbar-smooth', !!barSettings.target.smoothHealthDepletion);
      bar.style.setProperty('--hb-target-width', String(barSettings.target.width / 100));
      bar.style.setProperty('--hb-target-height', String(barSettings.target.height / 100));
      bar.style.setProperty('--hb-target-base-height', barSettings.theme === 'classic' ? '64px' : barClass.id === 'boss' ? '178px' : '124px');
      bar.style.setProperty('--hb-target-opacity', String(barSettings.target.opacity / 100));
      bar.style.setProperty('--hb-target-offset', `${barSettings.target.verticalOffset}px`);
      const bossLayout = barClass.id === 'boss' ? {
        'frame-top': BOSS_HEALTH_LAYOUT.frameTop, 'frame-height': BOSS_HEALTH_LAYOUT.frameHeight,
        'track-left': BOSS_HEALTH_LAYOUT.trackLeft, 'track-right': BOSS_HEALTH_LAYOUT.trackRight,
        'track-top': BOSS_HEALTH_LAYOUT.trackTop, 'track-height': BOSS_HEALTH_LAYOUT.trackHeight,
        'emblem-center-x': BOSS_HEALTH_LAYOUT.emblemCenterX, 'emblem-center-y': BOSS_HEALTH_LAYOUT.emblemCenterY,
        'emblem-width': BOSS_HEALTH_LAYOUT.emblemWidth, 'emblem-height': BOSS_HEALTH_LAYOUT.emblemHeight,
        'name-left': BOSS_HEALTH_LAYOUT.nameLeft, 'name-right': BOSS_HEALTH_LAYOUT.nameRight,
        'name-top': BOSS_HEALTH_LAYOUT.nameTop, 'name-height': BOSS_HEALTH_LAYOUT.nameHeight,
        'summary-top': BOSS_HEALTH_LAYOUT.summaryTop, 'extra-top': BOSS_HEALTH_LAYOUT.extraTop,
      } : null;
      if (bossLayout) for (const [key, value] of Object.entries(bossLayout)) bar.style.setProperty(`--hb-boss-${key}`, `${value * 100}%`);
      if (!visible) return;
      redrawTargetHealthBarFrame();
      $('#boss-emblem').src = `assets/ui/healthbars/${barClass.icon}.webp`;
      $('#boss-emblem').alt = barClass.label;
      // The encounter banner always names the boss. The optional name setting
      // controls creature labels above overhead bars only.
      $('#boss-name').textContent = barTarget.name || '';
      const tr = $('#boss-track');
      tr.querySelectorAll('.boss-mark').forEach((e) => e.remove());
      if (barTarget === activeBoss && activeBoss.raid) for (const k of activeBoss.raid.marks) { const d = el('div', 'boss-mark'); d.style.left = k * 100 + '%'; tr.appendChild(d); }
      const root = bar.parentElement;
      if (root) root.style.setProperty('--healthbar-objective-top', `${bar.offsetTop + bar.offsetHeight + 8}px`);
    });
    if (barTarget) {
      const actualHp = Math.max(0, Math.min(1, Number(barTarget.hp) / Math.max(1, Number(barTarget.maxHp))));
      set('bossHp', Math.round(actualHp * 1000) / 10, (v) => { $('#boss-fill').style.width = v + '%'; });
      set('bossValueText', healthBarValueText(barTarget, barSettings), (v) => { $('#boss-health-text').textContent = v; });
      const encounterState = barTarget === activeBoss ? (activeBoss.raid ? activeBoss.raid.label() : activeBoss.vel ? activeBoss.vel.label() : '') : '';
      set('bossSub', [healthBarSummaryText(barTarget, barSettings), encounterState].filter(Boolean).join('  ·  '), (v) => { $('#boss-sub').textContent = v; });
      set('bossExtra', [healthBarAffixText(barTarget), healthBarStatusText(barTarget)].filter(Boolean).join('   ·   '), (v) => { $('#boss-extra').textContent = v; });
      set('bossWard', !!(barTarget.ward && barTarget.ward < 1), (v) => { $('#boss-bar').classList.toggle('warded', v); });
    } else {
      set('bossValueText', '', (v) => { $('#boss-health-text').textContent = v; });
      set('bossSub', '', (v) => { $('#boss-sub').textContent = v; });
      set('bossExtra', '', (v) => { $('#boss-extra').textContent = v; });
      set('bossWard', false, (v) => { $('#boss-bar').classList.toggle('warded', v); });
    }
    // Retain the existing tracker node and custom HUD placement while it now
    // reports Infinite Endgame's clock and combined objectives.
    const run = w?.endgameRun;
    const progress = run ? endgameRunProgress(run) : null;
    set('rift', run ? `${run.depth}|${Math.ceil(progress.remainingMs/1000)}|${run.forcesDefeated}|${progress.requiredForceKills}|${run.bossDefeated}|${run.bossTotal}|${progress.expired}|${activeBoss ? 1 : 0}|${run.complete}` : '', () => {
      const bar = $('#rift-bar');
      bar.classList.toggle('hidden', !run);
      bar.classList.remove('urgent', 'boss', 'guard');
      if (!run) return;
      const left = Math.ceil(progress.remainingMs / 1000);
      $('#rift-tier').textContent = `Depth ${run.depth}`;
      $('#rift-clock').textContent = progress.expired
        ? `+${Math.floor(Math.max(0, progress.elapsedMs-run.limitMs)/60000)}:${String(Math.floor(Math.max(0, progress.elapsedMs-run.limitMs)/1000)%60).padStart(2,'0')}`
        : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      const requiredPct = Math.max(1, Math.round(run.requiredForces * 100));
      $('#rift-fill').style.width = `${Math.round(progress.forceFill * 10000) / 100}%`;
      const forceText = `${run.forcesDefeated}/${progress.requiredForceKills} required kills (${Math.floor(progress.forces*100)}%/${requiredPct}%)`;
      const bossText = progress.bossDone ? 'Boss complete' : run.bossActivated
        ? `Boss awake ${run.bossDefeated}/${run.bossTotal}` : `Boss dormant ${run.bossDefeated}/${run.bossTotal}`;
      $('#rift-pct').textContent = `${forceText} · ${bossText}${progress.expired ? ' · Overtime' : ''}`;
      bar.classList.toggle('urgent', !progress.expired && !run.complete && left <= 60);
      bar.classList.toggle('boss', !!activeBoss);
      bar.classList.toggle('guard', !progress.bossDone && !run.complete);
    });
    const expedition = w?.phobosExpedition;
    set('phobosExpeditionTimer', expedition ? `${Math.ceil(expedition.remainingMs / 1000)}|${expedition.status}` : '', () => {
      const timer = $('#phobos-expedition-timer');
      const clock = $('#phobos-expedition-clock');
      timer.classList.toggle('hidden', !expedition);
      if (expedition) {
        const left = Math.max(0, Number(expedition.remainingMs) || 0);
        clock.textContent = expedition.status === 'grace'
          ? `RETURN IN ${Math.max(1, Math.ceil((Number(expedition.graceRemainingMs) || 0) / 1000))}`
          : `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
        timer.classList.toggle('urgent', left <= 60_000 || expedition.status === 'grace');
      }
    });
    const forest = w?.biome?.id === 'dark_forest';
    const breach = !!w?.breach;
    const sand = (w?.biome?.id === 'sea_of_sand' || forest || breach) && w.overworldScenario?.hud ? w.overworldScenario.hud : null;
    set('sandHud', sand ? `${sand.title}|${sand.beat}|${sand.total}|${sand.progress}|${sand.timer}` : '', (v) => {
      const panel = $('#sand-objective');
      panel.classList.toggle('hidden', !sand);
      if (sand) {
        $('#sand-title').textContent = sand.title;
        $('#sand-beat').textContent = forest ? `Glades ${sand.beat}/${sand.total}` : breach ? `Shrines ${sand.beat}/${sand.total}` : `Area ${sand.beat}/${sand.total}`;
        $('#sand-progress').textContent = sand.progress;
        $('#sand-timer').textContent = sand.timer ? `Time ${sand.timer}` : '';
      }
    });
    // buffs
    this.buffT = (this.buffT || 0) - dt;
    if (this.buffT <= 0) {
      this.buffT = 0.25;
      const row = $('#buff-row'), debuffRow = $('#debuff-row');
      // Defiance stacks and the town's blessing ride on the save (game/defiance.js), shown as the first two
      const extra = [];
      if (c.defiance) extra.push({ id: 'defiance', iconKey: 'defiance', el: 'fire', name: `Defiance ${c.defiance.n}: ${defianceText(c.defiance.n)} until you clear Depth ${c.defiance.block + 4}`, color: '#ff5a2a', n: c.defiance.n });
      if (c.blessing) extra.push({ id: 'town_blessing', iconKey: `blessing:${c.blessing.id || c.blessing.name}`, el: 'holy', color: '#ffe080', name: `${c.blessing.name}: ${c.blessing.left} more depth${c.blessing.left > 1 ? 's' : ''}`, n: c.blessing.left });
      // minions out, per summoning skill (settings: minionCounts)
      const mins = new Map();
      if (G.settings.minionCounts !== false && w) for (const m of w.creatures) if (m.summon && !m.dead && m.owner === p && m.skillId && SKILLS[m.skillId]) mins.set(m.skillId, (mins.get(m.skillId) || 0) + 1);
      const isDebuff = (b) => !!(b.debuff || b.curse || Object.values(b.stats || {}).some((v) => Number(v) < 0));
      const activeBuffs = p.buffs.filter((b) => !b.hidden && (b.t == null || effectRemainingSeconds(b) != null));
      const buffs = activeBuffs.filter((b) => !isDebuff(b)), debuffs = activeBuffs.filter(isDebuff);
      // Potion regeneration is stored separately from Player.buffs. Map each live gameplay
      // timer independently so simultaneous uses cannot hide one another or share a timer.
      const potionEffects = potionRegenBuffs(p.potionRegen);
      const statusNames = { burn: ['Burning', 'fire', '#ff8b3d', 'Burn damage over time.'], poison: ['Poisoned', 'poison', '#8bd64b', 'Poison damage over time.'], bleed: ['Bleeding', 'blood', '#c83e48', 'Bleed damage over time.'], chill: ['Chilled', 'cold', '#9feaff', 'Movement is slowed by chill.'], slow: ['Slowed', 'shadow', '#b79ae8', 'Movement speed is reduced.'], freeze: ['Frozen', 'cold', '#8be4ff', 'Unable to act while frozen.'], stun: ['Stunned', 'light', '#ffe08a', 'Unable to act while stunned.'], fear: ['Feared', 'shadow', '#c394ef', 'Fleeing under fear.'], confuse: ['Confused', 'arcane', '#df9cff', 'Control is disrupted by confusion.'], shred: ['Shredded', 'blood', '#e27972', 'Defenses are reduced.'] };
      const statusEffects = Object.entries(p.status || {}).filter(([, effect]) => effect && effect.t > 0).map(([id, effect]) => {
        const [name, el, color, fallback] = statusNames[id] || [id[0]?.toUpperCase() + id.slice(1), 'shadow', '#bd8bd8', 'A temporary status effect.'];
        const detail = id === 'slow' || id === 'chill' ? `${fallback}${Number.isFinite(effect.amt) ? ` Strength: ${Math.round(effect.amt * 100)}%.` : ''}` : fallback;
        return { id: `status-${id}`, iconKey: `status:${id}`, name, description: effect.description || detail, el, color, curse: true, t: effect.t, max: effect.max };
      });
      const curseNames = { amp: ['Amplified', 'Damage taken is increased.'], weaken: ['Weakened', 'Damage dealt is reduced.'], leech: ['Life Drained', 'Striking attackers recover health.'], thorns: ['Cursed Thorns', 'A curse retaliates against attackers.'], decay: ['Decaying', 'Suffering periodic curse damage.'], mark: ['Marked', 'Marked to suffer additional damage.'], bomb: ['Cursed Bomb', 'A delayed explosive curse is active.'], doom: ['Doomed', 'A delayed shadow curse is active.'], slow: ['Cursed Slow', 'Movement speed is reduced.'], confuse: ['Confused', 'Control is disrupted by confusion.'], charm: ['Charmed', 'Temporarily under an enemy charm.'] };
      const curseEffects = Object.entries(p.curses || {}).filter(([, effect]) => effect && effect.t > 0).map(([id, effect]) => {
        const [name, description] = curseNames[id] || [id[0]?.toUpperCase() + id.slice(1), 'A temporary curse is active.'];
        return { id: `curse-${id}`, iconKey: `status:curse-${id}`, name, description, el: 'shadow', color: '#c15a83', curse: true, t: effect.t, max: effect.max };
      });
      const stackCount = (b) => {
        const n = Number(b.stacks ?? b.stackCount ?? b.count);
        return Number.isFinite(n) && n > 1 ? Math.floor(n) : null;
      };
      const buffDescription = (b) => {
        if (b.description) return b.description;
        const names = { dmg: 'damage', as: 'attack speed', speed: 'movement speed', armor: 'armor', res: 'resistances', regen: 'health regeneration', crit: 'critical chance', critDmg: 'critical damage', thorns: 'thorns', leech: 'life steal', block: 'block chance', life: 'maximum health', cdr: 'cooldown recovery', proj: 'projectile count', reduce: 'damage reduction', damageTakenPct: 'damage taken', mf: 'magic find', gf: 'gold find', xpPct: 'experience gain', area: 'area of effect', echo: 'echo chance', manaRegenPct: 'mana regeneration' };
        const effects = Object.entries(b.stats || {}).filter(([, value]) => typeof value === 'number' && value !== 0).map(([key, value]) => `${value < 0 ? 'reduced ' : 'increased '}${names[key] || key}`);
        return effects.length ? effects.join(', ') : 'Temporary effect.';
      };
      const timedEntry = (b, index) => {
        const source = b.iconItem || b.sourceItem || b.equipmentItem || {};
        const maximum = Number.isFinite(Number(b.max)) && Number(b.max) > 0 ? Number(b.max) : null;
        const skillId = b.iconSkill || b.skillId || b.sourceSkill || b.fromSkill || null;
        const name = b.name || 'Effect', description = buffDescription(b);
        const tip = () => {
          const remaining = effectRemainingSeconds(b);
          const duration = remaining != null ? `<div class="dim">Remaining: ${formatEffectDuration(remaining)}</div>` : '';
          const detail = `<div style="margin:4px 0">${escapeHtml(description)}</div>${duration}`;
          return SKILLS[skillId] ? skillBriefTip(SKILLS[skillId], detail) : `<b style="color:var(--gold-bright)">${escapeHtml(name)}</b>${detail}`;
        };
        return {
          key: `${b.id || b.name || 'effect'}:${index}:${b.iconKey || ''}:${b.iconSkill || ''}:${source.type || ''}:${source.kind || ''}:${source.icon || ''}:${source.base || ''}:${source.art || ''}`,
          icon: buffIconURL(b), name, description, tooltip: tip,
          t: effectRemainingSeconds(b), max: maximum, stack: stackCount(b),
        };
      };
      const simpleEntry = (key, icon, title, count, minion = false, tooltip = null) => ({ key, icon, title, count, minion, tooltip });
      const buffsShown = [...buffs, ...potionEffects];
      const toTimed = (arr) => arr.map(timedEntry);
      const helpful = [
        ...extra.map((x) => simpleEntry(`extra:${x.id}`, buffIconURL(x), x.name, x.n)),
        ...[...mins].map(([id, n]) => simpleEntry(`minion:${id}`, skillIconURL(SKILLS[id]), `${SKILLS[id].name}: ${n} out`, n, true,
          () => skillBriefTip(SKILLS[id], `<div class="dim">Active summons: ${n}</div>`))),
      ];
      const helpfulTimed = toTimed(buffsShown), harmfulTimed = toTimed([...debuffs, ...statusEffects, ...curseEffects]);
      const updateRow = (target, entries, rowKey) => {
        if (target.dataset.renderKey !== rowKey) {
          target.replaceChildren(...entries.map((x) => {
            const d = el('div', `buff${x.minion ? ' minion' : ''}`);
            const im = new Image(); im.draggable = false; im.alt = ''; im.src = x.icon; im.style.width = '100%'; im.style.height = '100%'; d.appendChild(im);
            const time = el('span', 'buff-time'); d.appendChild(time);
            const stack = el('span', 'buff-stack'); d.appendChild(stack);
            if (x.tooltip) UI.tip(d, x.tooltip, { key: `hud-effect:${x.key}` });
            return d;
          }));
          target.dataset.renderKey = rowKey;
        }
        for (let i = 0; i < entries.length; i++) {
          const x = entries[i], node = target.children[i];
          const title = x.t != null ? `${x.name}: ${x.description} · ${formatEffectDuration(x.t)} remaining` : x.title;
          node.setAttribute('aria-label', title || x.name || 'Effect');
          const time = node.querySelector('.buff-time'), stack = node.querySelector('.buff-stack');
          const duration = x.t != null ? formatEffectDuration(x.t) : '';
          if (time.textContent !== duration) time.textContent = duration;
          time.hidden = !duration;
          const stacks = x.stack ?? x.count;
          const stackText = stacks != null ? String(stacks) : '';
          if (stack.textContent !== stackText) stack.textContent = stackText;
          stack.hidden = !stackText;
          node.style.setProperty('--buff-progress', x.t != null && x.max ? String(Math.max(0, Math.min(1, x.t / x.max))) : '1');
          node.classList.toggle('no-duration-progress', x.t != null && !x.max);
          node.classList.toggle('minion', !!x.minion);
        }
      };
      // Only rebuild icons when their membership or source changes. Timers update in place,
      // so the changing duration cannot tear down layout or move a customized window.
      const structureKey = (entries) => entries.map((x) => `${x.key}:${x.stack ?? x.count ?? ''}`).join('|');
      updateRow(row, [...helpful, ...helpfulTimed], structureKey([...helpful, ...helpfulTimed]));
      updateRow(debuffRow, harmfulTimed, structureKey(harmfulTimed));
      // the message log grows up from the skill bar: keep it below the buff row (phones in landscape are short);
      // measured only when the row's size or the layout changed, since reading rects forces a layout mid frame
      // (below the whole left column, which includes the target window and buff row)
      const lg = $('#log'), lk = `${row.children.length}:${debuffRow.children.length}|${innerWidth}x${innerHeight}|${document.body.className}|${$('#target-box').className}`;
      const lr = lg && this.last.logFit !== lk && !document.body.classList.contains('portrait') && lg.getBoundingClientRect();
      if (lr && lr.width) {   // (not while the HUD is hidden: nothing has a size then)
        this.last.logFit = lk;
        const room = Math.floor(lr.bottom - $('#hud-top-left').getBoundingClientRect().bottom - 6);
        const v = Math.max(0, room) + 'px';
        if (lg.style.maxHeight !== v) lg.style.maxHeight = v;
      }
    }
    this.updateStats(dt);
    const minimapStart = profileStart();
    drawMinimap(w, dt, $('#minimap'));
    if (minimapStart) profileRecord('minimap', profileEnd(minimapStart));
    // The layout editor owns static samples for currently inactive HUD widgets.
    // Reassert those samples after gameplay HUD updates without invoking events.
    G.uiLayoutCustomizer?.refreshPreviews?.();
  },

  /** The stats plaque: level, attack, sheet DPS and the real 30 s average, refreshed every 0.1 s. */
  updateStats(dt) {
    const p = G.player, c = G.char;
    if (Meter.char !== c) { Meter.char = c; Meter.reset(); this.sheetT = 0; }
    const stats = $('#hero-stats');
    if (stats) stats.classList.toggle('hidden', G.settings.showHeroStats === false);
    const meter = $('#damage-meter');
    if (meter) meter.classList.toggle('hidden', G.settings.showHeroStats === false);
    if (G.settings.showHeroStats === false) {
      if (G.world) this.updateTarget();
      return;
    }
    this.statT = (this.statT || 0) - dt;
    if (this.statT > 0) return;
    this.statT = 0.1;
    this.sheetT = (this.sheetT || 0) - 0.1;
    if (this.sheetT <= 0) { this.sheetT = 0.5; this.sheet = heroDamage(p); }
    const set = (key, v, fn) => { if (this.last[key] !== v) { this.last[key] = v; fn(v); } };
    set('hsl', c.level, (v) => { $('#hs-lvl').textContent = v; });
    const dl = heroDmgLevel(c);
    set('hsa', fmtDmg(shownDmg(this.sheet.atk, dl)), (v) => { $('#hs-atk').textContent = v; });
    set('hsd', fmtDmg(shownDmg(this.sheet.dps, dl)), (v) => { $('#hs-dps').textContent = v; });
    set('hsv', fmtDmg(Meter.avg()), (v) => { $('#hs-avg').textContent = v; });
    set('hsk', fmtInt(c.kills || 0), (v) => { $('#hs-kills').textContent = v; });
    set('hsx', fmtInt(c.deaths || 0), (v) => { $('#hs-deaths').textContent = v; });
    // a bar per second for the last 30 s, with the average as a gold line
    const cv = $('#hs-spark'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const secs = Meter.perSecond(30), avg = Meter.avg(), top = Math.max(1, avg * 1.6, ...secs);
    g.clearRect(0, 0, W, H);
    const bw = W / 30;
    for (let i = 0; i < 30; i++) {
      const h = Math.round((secs[i] / top) * (H - 2));
      if (!h) continue;
      g.fillStyle = i === 29 ? '#ff7a30' : i > 24 ? '#c8200e' : '#7a1008';
      g.fillRect(Math.round(i * bw), H - h, Math.max(1, Math.round(bw) - 1), h);
    }
    if (avg > 0) { g.fillStyle = '#ffd860'; g.fillRect(0, Math.round(H - 1 - (avg / top) * (H - 2)), W, Math.max(1, G.dpr)); }
    this.updateTarget();
  },

  ensureEnemyHistory() {
    if (this.enemyHistoryLoaded) return;
    this.enemyHistory = loadEnemyHistory();
    this.enemyHistorySaver = createEnemyHistorySaveQueue(this.enemyHistory);
    this.enemyHistoryIndex = this.enemyHistory.length - 1;
    this.enemyHistoryLoaded = true;
    this.paintEnemyHistoryControls();
  },
  paintEnemyHistoryControls() {
    const history = this.enemyHistory || [], index = clamp(this.enemyHistoryIndex, 0, Math.max(0, history.length - 1));
    const prev = $('#tb-previous'), next = $('#tb-next'), position = $('#tb-history-position');
    if (prev) prev.disabled = history.length < 2 || index <= 0;
    if (next) next.disabled = history.length < 2 || !this.enemyHistoryReviewing || index >= history.length - 1;
    if (position) position.textContent = history.length ? `${index + 1} of ${history.length}` : '0 of 0';
  },
  recordEnemy(target) {
    this.ensureEnemyHistory();
    if (!target._enemyHistoryKey) target._enemyHistoryKey = `enemy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    if (this.enemyHistory.some((entry) => entry.key === target._enemyHistoryKey)) return;
    const dungeonAffixes = (target.dungeonAffixIds || []).filter((id) => DUNGEON_AFFIX_BY_ID[id]);
    const snapshot = {
      key: target._enemyHistoryKey,
      name: target.name || 'Unknown Enemy', arch: target.arch || '', art: target.art || '', swap: target.swap || null,
      impVariant: target.impVariant || TREASURE_IMPS.find((imp) => imp.name === target.name)?.id || '',
      classId: target.classId || '', classPal: target.classPal || null,
      sprite: target.sprite || '', pal: target.pal || null, rank: target.rank || 'normal', level: target.level || 1,
      hp: target.hp || 0, maxHp: target.maxHp || 0, dmg: target.dmg || 0, speed: target.speed || 0,
      el: target.el || 'phys', res: Object.fromEntries(Object.entries(target.res || {}).filter(([, value]) => Number.isFinite(Number(value))).map(([key, value]) => [key, Number(value)])),
      affixes: Array.isArray(target.affixes) ? target.affixes.slice() : [], dungeonAffixes,
      depth: G.world?.depth || 0, area: G.world?.biome?.name || G.world?.biome?.id || '', dead: !!target.dead,
      // Keep encounter recording cheap in the update loop. Art is reconstructed from its saved
      // identifiers on demand; older records with stored thumbnails remain supported.
      thumbnail: '',
    };
    const { added, removedOldest } = appendEnemyHistory(this.enemyHistory, snapshot);
    if (!added) return;
    if (removedOldest && this.enemyHistoryReviewing) this.enemyHistoryIndex = Math.max(0, this.enemyHistoryIndex - 1);
    else if (!this.enemyHistoryReviewing) this.enemyHistoryIndex = this.enemyHistory.length - 1;
    // At most 100 compact records are stored; if a browser denies storage, live targeting still works.
    this.enemyHistorySaver?.schedule();
    this.paintEnemyHistoryControls();
  },
  navigateEnemyHistory(direction) {
    this.ensureEnemyHistory();
    if (!this.enemyHistory.length) return;
    const from = this.enemyHistoryReviewing ? this.enemyHistoryIndex : this.enemyHistory.length - 1;
    this.enemyHistoryIndex = clamp(from + direction, 0, this.enemyHistory.length - 1);
    this.enemyHistoryReviewing = this.enemyHistoryIndex < this.enemyHistory.length - 1;
    this.last.tbCls = this.last.tbName = this.last.tbHp = this.last.tbSub = this.last.tbStats = this.last.tbAffixes = this.last.tbResists = null;
    this.tbImg = null; this.tbFor = null;
    this.paintEnemyHistoryControls();
    this.updateTarget();
  },
  historyImage(record) {
    const impVariant = record.impVariant || TREASURE_IMPS.find((imp) => imp.name === record.name)?.id;
    if (impVariant) {
      let img = this.enemyHistoryImages.get(record.key);
      if (!img) {
        img = new Image();
        img.onload = () => { if (this.enemyHistoryReviewing && this.enemyHistory[this.enemyHistoryIndex]?.key === record.key) this.updateTarget(); };
        img.src = IMP_SPRITE_PATH(impVariant);
        this.enemyHistoryImages.set(record.key, img);
        while (this.enemyHistoryImages.size > 12) this.enemyHistoryImages.delete(this.enemyHistoryImages.keys().next().value);
      }
      if (img.complete && img.naturalWidth) return img;
      return null;
    }
    if (record.thumbnail) {
      let img = this.enemyHistoryImages.get(record.key);
      if (!img) {
        img = new Image();
        img.onload = () => { if (this.enemyHistoryReviewing && this.enemyHistory[this.enemyHistoryIndex]?.key === record.key) this.updateTarget(); };
        img.src = record.thumbnail;
        this.enemyHistoryImages.set(record.key, img);
        while (this.enemyHistoryImages.size > 12) this.enemyHistoryImages.delete(this.enemyHistoryImages.keys().next().value);
      }
      if (img.complete && img.naturalWidth) return img;
    }
    return (record.art && enemyImage(record.art, record.swap)) ||
      (record.classId && classSprite(record.classId, 150, record.classPal || null)) ||
      (record.sprite && pixelSprite(record.sprite, record.pal, 6)) || null;
  },

  /** The target window: the hovered / attacked / last-hit monster's picture and name; it stays up, greyed, once slain. */
  updateTarget() {
    const p = G.player, w = G.world, box = $('#target-box');
    if (!box) return;
    box.classList.toggle('no-pic', G.settings.showTargetSprite === false);
    box.classList.toggle('no-info', G.settings.showEnemyInformation === false);
    if (this.tbWorld !== w) { this.tbWorld = w; this.tb = null; if (G.lastHit && !w.creatures.includes(G.lastHit)) G.lastHit = null; }
    const live = isPlayerTargetable;
    const at = p.attackTarget && p.attackTarget.target;
    const cur = live(G.hover) ? G.hover : live(at) ? at : live(G.lastHit) ? G.lastHit : null;
    if (cur) {
      const historyStart = profileStart();
      this.recordEnemy(cur);
      if (historyStart) profileRecord('enemyHistory', profileEnd(historyStart));
    }
    if (cur && !this.enemyHistoryReviewing) this.tb = cur;
    const historical = this.enemyHistoryReviewing ? this.enemyHistory[this.enemyHistoryIndex] : (!cur && !this.tb ? this.enemyHistory.at(-1) : null);
    const t = historical || this.tb;
    let targetContentChanged = false;
    const set = (key, v, fn) => { if (this.last[key] !== v) { this.last[key] = v; fn(v); targetContentChanged = true; } };
    this.paintEnemyHistoryControls();
    // Reconcile visibility directly: a cached target state must not leave the old hidden class behind.
    syncTargetPanelVisibility(box, G.settings.showTargetBox, !!t);
    this.last.tbOn = !!t;
    if (G.settings.showTargetBox === false) return;
    if (!t) return;
    const dead = !!t.dead || t.hp <= 0;
    const noPic = G.settings.showTargetSprite === false;
    const noInfo = G.settings.showEnemyInformation === false;
    set('tbCls', (dead ? 'dead ' : '') + (this.tbBig ? 'big ' : '') + (noPic ? 'no-pic ' : '') + (noInfo ? 'no-info ' : '') + 'r-' + (t.rank || 'normal'), (v) => {
      const ranks = ['r-normal', 'r-champion', 'r-unique', 'r-boss', 'r-nemesis', 'r-treasure-imp', 'r-companion'];
      box.classList.remove('dead', 'big', 'no-pic', 'no-info', ...ranks);
      for (const name of v.trim().split(/\s+/)) if (name) box.classList.add(name);
    });
    set('tbName', t.name || '???', (v) => { $('#tb-name').textContent = v; box.title = v; });
    const hpNow = Math.max(0, Number(t.hp) || 0), hpMax = Math.max(0, Number(t.maxHp) || 0);
    const hpPct = dead || !hpMax ? 0 : Math.ceil(clamp(hpNow / hpMax, 0, 1) * 100);
    set('tbHp', `${hpPct}|${hpNow}|${hpMax}`, () => {
      $('#tb-fill').style.setProperty('--fill', hpPct + '%');
      $('#tb-hp-text').textContent = `${fmtInt(hpNow)} / ${fmtInt(hpMax)}`;
      $('#tb-track').setAttribute('aria-label', `Health: ${fmtInt(hpNow)} of ${fmtInt(hpMax)}`);
    });
    const resources = enemyResourcePools(t);
    const resourceStructure = JSON.stringify(resources.map((item) => [item.kind, item.name, item.color || '', t.classId || '']));
    if (this.last.tbResourceStructure !== resourceStructure) {
      this.last.tbResourceStructure = resourceStructure;
      const holder = $('#tb-resources');
      holder.replaceChildren();
      const build = document.querySelector('meta[name="velscour-build-id"]')?.content || '';
      const version = build ? `?v=${encodeURIComponent(build)}` : '';
      for (const resource of resources) {
        const track = document.createElement('div');
        track.className = 'character-portrait-meter tb-resource-track';
        track.dataset.resourceKind = resource.kind;
        track.title = resource.name;
        track.setAttribute('aria-label', resource.name);
        const fill = document.createElement('i'), text = document.createElement('b');
        fill.dataset.resourceFill = resource.kind;
        text.dataset.resourceText = resource.kind;
        track.append(fill, text); holder.append(track);
        const fallbackColor = resource.kind === 'rage' ? '#e06b20' : resource.kind.includes('combo') ? '#c51f39' : resource.color;
        applyLiquidMeterTexture(fill, `assets/ui/hud-orb-mana.webp${version}`, {
          classId: t.classId || 'wizard', tint: true, color: fallbackColor || null,
        });
      }
    }
    const resourceValues = JSON.stringify(resources.map((item) => [item.kind, item.current, item.max]));
    set('tbResourceValues', resourceValues, () => {
      for (const resource of resources) {
        const track = $(`#tb-resources [data-resource-kind="${resource.kind}"]`);
        if (!track) continue;
        track.querySelector('i').style.setProperty('--fill', `${clamp(resource.current / resource.max * 100, 0, 100)}%`);
        track.querySelector('b').textContent = `${fmtInt(resource.current)} / ${fmtInt(resource.max)}`;
        track.setAttribute('aria-label', `${resource.name}: ${fmtInt(resource.current)} of ${fmtInt(resource.max)}`);
      }
    });
    const rank = { champion: 'Champion', unique: 'Unique', boss: 'Boss' }[t.rank] || '';
    const prefix = historical ? `Recorded · Depth ${t.depth || '\u2014'}` : '';
    set('tbLevel', t.level ? String(t.level) : '', (v) => { $('#tb-level').textContent = v; });
    set('tbSub', [dead ? 'Slain' : '', rank, prefix].filter(Boolean).join(' · '), (v) => { $('#tb-sub').textContent = v; });
    const statsText = [`HP ${fmtInt(Math.max(0, t.hp || 0))} / ${fmtInt(Math.max(0, t.maxHp || 0))}`, `Damage ${fmtInt(Math.max(0, t.dmg || 0))}`, t.el ? `Type ${t.el}` : '', t.speed ? `Speed ${Number(t.speed).toFixed(1)}` : '', t.area || ''].filter(Boolean).join(' · ');
    set('tbStats', statsText, (v) => { $('#tb-stats').textContent = v; });
    const eliteNames = (t.affixes || []).map((id) => ELITE_AFFIXES[id]?.name || id);
    const dungeonNames = (t.dungeonAffixes || []).map((id) => DUNGEON_AFFIX_BY_ID[id]?.name || id);
    const affixText = [...eliteNames.map((name) => `Elite: ${name}`), ...dungeonNames.map((name) => `Dungeon: ${name}`)].join(' · ') || 'None';
    set('tbAffixes', `Affixes: ${affixText}`, (v) => { $('#tb-affixes').textContent = v; });
    const resistText = Object.entries(t.res || {}).filter(([, value]) => Number.isFinite(Number(value)) && Number(value) !== 0)
      .map(([type, value]) => `${RESISTANCE_LABELS[type] || type}: ${Math.round(Number(value) * 100)}%`).join(' · ') || 'None';
    set('tbResists', `Resistances: ${resistText}`, (v) => { $('#tb-resists').textContent = v; });
    if (targetContentChanged) G.uiLayoutCustomizer?.refreshElement?.('current-enemy');
    if (noPic || (dead && !historical)) return; // preserve the live target's last living art; history keeps its recorded artwork
    const img = historical ? this.historyImage(historical) : t.impVariant && t.artFrame
      ? (t.artFrame()?.img || (t.spriteImage && t.spriteImage()))
      : (t.spriteImage && t.spriteImage());
    const imageKey = historical ? historical.key : t;
    const busy = effects.length > 6 || particles.length > 250;
    const sameImage = this.tbImg === img && this.tbFor === imageKey;
    const refreshRough = sameImage && this.tbRough && !busy;
    if (!img || !img.width || (sameImage && !refreshRough)) return;
    this.tbRough = busy && !boxes.has(img);
    this.tbImg = img; this.tbFor = imageKey;
    const cv = $('#tb-pic'), g = cv.getContext('2d'), S = cv.width, pad = Math.round(S * 0.05);
    const last = sizeBox.get(t.look || t.name) || [], box0 = last[0] === img.width && last[1] === img.height ? last[2] : null;
    const bx4 = this.tbRough ? box0 || [0, 0, img.width, img.height] : opaqueBox(img), [bx, by, bw, bh] = bx4;
    if (!this.tbRough) { if (sizeBox.size > 200) sizeBox.clear(); sizeBox.set(t.look || t.name, [img.width, img.height, bx4]); }
    const k = Math.min((S - pad * 2) / bw, (S - pad * 2) / bh);
    const dw = bw * k, dh = bh * k;
    g.clearRect(0, 0, S, S);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    drawFiltered(g, 'brightness(1.35) contrast(1.1)', img, bx, by, bw, bh, (S - dw) / 2, S - pad - dh, dw, dh); // dungeon art is dark; lift it so it reads small
  },

  /** The level-up banner: a dark vignette, the title and new level bleeding in from blur, then Velscour's two lines. */
  levelUp(level, sound) {
    const box = $('#levelup'), num = $('#lu-num'), sub = $('#levelup .lu-sub');
    num.textContent = level;
    if (sub) sub.innerHTML = level % 5 === 0 ? '+5 attribute points &middot; +1 skill point &middot; +1 aptitude point' : '+5 attribute points &middot; +1 skill point';
    const now = performance.now();
    if (this.lu && now < this.lu.end) { // more levels while it's up: punch the number again
      num.classList.remove('punch'); void num.offsetWidth; num.classList.add('punch');
      return;
    }
    if (this.lu) this.lu.timers.forEach(clearTimeout);
    const at = sound ? sound.voiceAt : 0.55, dur = 5;
    const lu = this.lu = { end: now + (at + dur + 0.6) * 1000, timers: [] };
    const later = (s, fn) => lu.timers.push(setTimeout(fn, s * 1000));
    let deck = {};
    try { deck = JSON.parse(localStorage.getItem(TAUNT_KEY) || '{}') || {}; } catch (e) { /* a fresh deck */ }
    const t = pickTaunt(G.char, deck);
    try { localStorage.setItem(TAUNT_KEY, JSON.stringify(deck)); } catch (e) { /* ignore */ }
    box.classList.remove('hidden', 'play', 'out'); num.classList.remove('punch');
    $('#center-msg')?.classList.add('below'); // a showing area title steps out of the banner's way
    box.dataset.mood = t.mood;
    $('#lu-l1').textContent = t.l1; $('#lu-l2').textContent = t.l2;
    // restart the animation on the next frame, not with a forced synchronous layout (offsetWidth) mid game frame
    requestAnimationFrame(() => requestAnimationFrame(() => { if (this.lu === lu) box.classList.add('play'); }));
    later(at + dur + 0.1, () => box.classList.add('out'));
    later(at + dur + 0.9, () => box.classList.add('hidden'));
  },

  applyVisibilitySettings() {
    const stats = $('#hero-stats');
    if (stats) stats.classList.toggle('hidden', G.settings.showHeroStats === false);
    if (stats) stats.classList.toggle('transparent-background', G.settings.transparentHeroStatsBackground === true);
    const meter = $('#damage-meter');
    if (meter) meter.classList.toggle('hidden', G.settings.showHeroStats === false);
    if (meter) meter.classList.toggle('transparent-background', G.settings.transparentDamageMeterBackground === true);
    const box = $('#target-box');
    if (box) {
      box.classList.toggle('no-pic', G.settings.showTargetSprite === false);
      box.classList.toggle('no-info', G.settings.showEnemyInformation === false);
      if (G.world) this.updateTarget();
    }
  },

  setArea(name, sub, affixes = []) {
    const an = $('#area-name'), as = $('#area-sub'), af = $('#area-affixes');
    if (an) an.textContent = name;
    if (as) as.textContent = sub || '';
    if (af) {
      const active = (Array.isArray(affixes) ? affixes : []).map((entry) => {
        if (entry && typeof entry === 'object') return DUNGEON_AFFIX_BY_ID[entry.id] || entry;
        return DUNGEON_AFFIX_BY_ID[entry] || Object.values(DUNGEON_AFFIX_BY_ID).find((affix) => affix.name === entry);
      }).filter((affix) => affix?.name && dungeonAffixIconURL(affix.id)).slice(0, 5);
      af.replaceChildren();
      if (active.length) {
        af.appendChild(el('div', 'area-affix-heading', 'Active Affixes'));
        const list = el('div', 'area-affix-list');
        const environment = af.closest('.hud-environment-info');
        setEnvironmentAffixAlignment(environment, list, environment?.dataset.textAlign || 'left');
        for (const affix of active) {
          const row = el('div', 'area-affix-row');
          const icon = el('img', 'area-affix-icon');
          icon.src = dungeonAffixIconURL(affix.id);
          icon.alt = '';
          icon.width = 20;
          icon.height = 20;
          icon.draggable = false;
          row.append(icon, el('span', 'area-affix-name', escapeHtml(affix.name)));
          UI.tip(row, () => `<b>${escapeHtml(affix.name)}</b><div>${escapeHtml(affix.description || 'Dungeon affix')}</div>`);
          list.appendChild(row);
        }
        af.appendChild(list);
      }
      af.classList.toggle('hidden', !active.length);
    }
    // Area names and affix rows are rebuilt during town/dungeon transitions.
    // Reapply their saved viewport anchor after that content/layout change.
    G.uiLayoutCustomizer?.applyElement?.('environment-info');
  },
  show(v) { $('#hud').classList.toggle('hidden', !v); if (v) { this.layoutMobile(); this.applyVisibilitySettings(); CharacterPortrait.refreshSettings(); } },
};

function slotTip(map) {
  if (typeof map === 'string') {
    if (!(G.char?.potions?.[map] > 0)) return `<b>No ${escapeHtml(potionName(map, 1))} carried</b><div class="dim">Key ${{ hp: 'Z', mp: 'X', rejuv: 'R', fury: 'V' }[map]} · Collect a potion to fill this slot.</div>`;
    const rank = highestAvailablePotionRank(G.char, map);
    return `<b>${potionName(map, rank)}</b><div class="dim">Key ${{ hp: 'Z', mp: 'X', rejuv: 'R', fury: 'V' }[map]} · ${potionDescription(map, rank)}</div>`;
  }
  const id = G.char.bar[map];
  if (!id) return `<b>Empty slot [${SLOT_LABELS[map]}]</b><div class="dim">Click to choose a skill, or drag one here from Mastery (K).</div>`;
  const sk = SKILLS[id];
  if (!sk) return `<b>Unavailable skill</b><div class="dim">Slot ${SLOT_LABELS[map]} can be reassigned from Mastery.</div>`;
  return skillBriefTip(sk, `<div class="dim">Action bar slot ${SLOT_LABELS[map]} · Click to change</div>`);
}

/** Pick a learned skill for a bar slot. */
export function chooser(slotIdx) {
  const c = G.char;
  const learned = CLASS_SKILLS[c.classId].filter((s) => (c.skills[s.id] || 0) > 0);
  const html = learned.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-height:55vh;overflow:auto">${learned.map((s) => `<button class="btn small" data-id="${s.id}" style="display:flex;align-items:center;gap:6px;padding:4px 8px"><img src="${skillIconURL(s)}" style="width:32px;height:32px">${escapeHtml(s.name)}</button>`).join('')}</div>`
    : '<p>You have not learned any skills yet. Open Mastery (K).</p>';
  const d = UI.dialog({ title: `Assign slot ${SLOT_LABELS[slotIdx]}`, html, buttons: [{ label: 'Clear slot', fn: () => { c.bar[slotIdx] = null; UI.refresh(); } }, { label: 'Close' }] });
  d.box.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => { d.close(); assign(slotIdx, b.dataset.id); }; });
}
