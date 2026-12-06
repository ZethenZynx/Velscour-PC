import { manaPoolColor } from '../data/mana-pool-colors.js';

export const ACTION_BAR_THEMES = Object.freeze({
  velscour: Object.freeze({
    id: 'velscour',
    health: '#a61619',
    resource: manaPoolColor,
    metal: '#8f6636',
    gold: '#e4bd72',
    shadow: '#110c08',
    standardHeight: 296,
    compactHeight: 244,
  }),
});

const SLOT_W = 68;
const ORB_X = Object.freeze([154, 1846]);
const cache = new Map();

function color(hex, factor) {
  const value = String(hex || '#4169e1').replace('#', '');
  const channels = value.match(/.{2}/g)?.map((part) => parseInt(part, 16)) || [65, 105, 225];
  return `#${channels.map((v) => Math.round(Math.max(0, Math.min(255, v * factor))).toString(16).padStart(2, '0')).join('')}`;
}

export function actionBarLayout(mode = 'standard', slotCount = 18) {
  const compact = mode === 'compact';
  const width = 2000, height = compact ? 244 : 296;
  const left = 279, right = 1720, usable = right - left;
  const gap = (usable - slotCount * SLOT_W) / Math.max(1, slotCount - 1);
  const slotY = compact ? 52 : 82, slotH = compact ? 82 : 78;
  const xp = compact ? { x: 263, y: 155, w: 1474, h: 17 } : { x: 263, y: 239, w: 1474, h: 17 };
  return {
    w: width, h: height,
    slots: Array.from({ length: slotCount }, (_, i) => ({ x: left + i * (SLOT_W + gap), y: slotY, w: SLOT_W, h: slotH })),
    slotPanel: compact ? null : { y: slotY + slotH + 2, h: 40 },
    orbs: ORB_X.map((cx) => ({ cx, cy: compact ? 122 : 148, r: 92 })),
    xp,
    barTop: compact ? 28 : 56,
    xpCompact: xp,
  };
}

function slotFrames(layout, mode, theme) {
  const compact = mode === 'compact';
  const frame = layout.slots.map((slot, i) => {
    const x = slot.x.toFixed(2), y = slot.y;
    const panel = compact ? '' : `<g transform="translate(${x} ${layout.slotPanel.y})">
      <path d="M2 0H66L68 4V37L64 40H4L0 36V4Z" fill="url(#panel)" stroke="url(#edge)" stroke-width="1.6"/>
      <path d="M5 3H63M4 36H64" fill="none" stroke="#e3bc70" stroke-opacity=".48" stroke-width=".7"/>
      <path d="M4 6V34M64 6V34" stroke="#080706" stroke-opacity=".9" stroke-width="1"/>
      <circle cx="5" cy="5" r="1.3" fill="#eccb83"/><circle cx="63" cy="5" r="1.3" fill="#eccb83"/>
    </g>`;
    return `<g id="action-slot-${i}" transform="translate(${x} ${y})">
      <path d="M4 0H64L68 4V72L64 78H4L0 72V5Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="2"/>
      <path d="M7 5H61L63 8V68L60 72H8L5 68V9Z" fill="url(#recess)" stroke="#d4ad66" stroke-opacity=".8" stroke-width="1"/>
      <path d="M9 8H59M8 68H60" stroke="#f0d89c" stroke-opacity=".22"/>
      <path d="M3 7L7 3M65 7L61 3M3 70L7 75M65 70L61 75" stroke="#f0d89c" stroke-opacity=".65" stroke-width="1"/>
      <circle cx="5.5" cy="5.5" r="1.7" fill="#b52321" stroke="#f3cd7f" stroke-width=".7"/>
      <circle cx="62.5" cy="5.5" r="1.7" fill="#b52321" stroke="#f3cd7f" stroke-width=".7"/>
      <circle cx="5.5" cy="72" r="1.5" fill="#a91e1b" stroke="#e5bd71" stroke-width=".6"/>
      <circle cx="62.5" cy="72" r="1.5" fill="#a91e1b" stroke="#e5bd71" stroke-width=".6"/>
      <path d="M23 2H45" stroke="#fff0c7" stroke-opacity=".42" stroke-width=".8"/>
    </g>${panel}`;
  }).join('');
  return frame;
}

function orb(cx, cy, id) {
  return `<g id="orb-${id}">
    <circle cx="${cx}" cy="${cy}" r="100" fill="none" stroke="url(#metal)" stroke-width="12"/>
    <circle cx="${cx}" cy="${cy}" r="99" fill="none" stroke="#f0d18a" stroke-width="1.4"/>
    <circle cx="${cx}" cy="${cy}" r="94" fill="none" stroke="#140d08" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy - 104}" r="7" fill="#9f1d19" stroke="#f1d18b" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy + 104}" r="7" fill="#9f1d19" stroke="#f1d18b" stroke-width="2"/>
    <circle cx="${cx - 104}" cy="${cy}" r="7" fill="#9f1d19" stroke="#f1d18b" stroke-width="2"/>
    <circle cx="${cx + 104}" cy="${cy}" r="7" fill="#9f1d19" stroke="#f1d18b" stroke-width="2"/>
    <path d="M${cx} ${cy - 115}l9 9-9 9-9-9zM${cx} ${cy + 97}l9 9-9 9-9-9z" fill="url(#gold)" stroke="#080605" stroke-width="1.5"/>
  </g>`;
}

export function actionBarSvg({ mode = 'standard', slotCount = 18, themeId = 'velscour' } = {}) {
  const theme = ACTION_BAR_THEMES[themeId] || ACTION_BAR_THEMES.velscour;
  const cacheKey = `${theme.id}|${mode}|${slotCount}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const layout = actionBarLayout(mode, slotCount), compact = mode === 'compact';
  const height = layout.h, cy = layout.orbs[0].cy;
  const [lifeOrb, manaOrb] = layout.orbs;
  const xp = layout.xp;
  const railTop = compact ? 27 : 55, railBottom = compact ? 144 : 224;
  const slotArt = slotFrames(layout, mode, theme);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="${height}" viewBox="0 0 2000 ${height}" preserveAspectRatio="none">
    <defs>
      <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#e1bb75"/><stop offset=".12" stop-color="#4b3824"/><stop offset=".3" stop-color="#130e0a"/><stop offset=".72" stop-color="#312315"/><stop offset=".9" stop-color="#806039"/><stop offset="1" stop-color="#1a1109"/></linearGradient>
      <linearGradient id="edge" x2="1" y2="1"><stop stop-color="#fff0bd"/><stop offset=".22" stop-color="#926b3b"/><stop offset=".5" stop-color="#271b10"/><stop offset=".78" stop-color="#c89b56"/><stop offset="1" stop-color="#fff0bd"/></linearGradient>
      <linearGradient id="gold" x2="0" y2="1"><stop stop-color="#fff0bc"/><stop offset=".38" stop-color="#d09e52"/><stop offset="1" stop-color="#60401d"/></linearGradient>
      <linearGradient id="recess" x2="0" y2="1"><stop stop-color="#191613"/><stop offset=".55" stop-color="#080807"/><stop offset="1" stop-color="#211911"/></linearGradient>
      <linearGradient id="panel" x2="0" y2="1"><stop stop-color="#574026"/><stop offset=".12" stop-color="#21170f"/><stop offset="1" stop-color="#0a0806"/></linearGradient>
    </defs>
    <g aria-hidden="true">
      <path d="M235 ${railTop + 11}Q235 ${railTop} 250 ${railTop}H1750Q1765 ${railTop} 1765 ${railTop + 11}V${railBottom}Q1765 ${railBottom + 8} 1750 ${railBottom + 8}H250Q235 ${railBottom + 8} 235 ${railBottom}Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="3"/>
      <path d="M250 ${railTop + 9}H1750V${railBottom - 1}H250Z" fill="url(#recess)" stroke="#e7c27c" stroke-opacity=".58" stroke-width="1.4"/>
      <path d="M257 ${railTop + 13}H1743M257 ${railBottom - 6}H1743" stroke="#f1d89f" stroke-opacity=".28" stroke-width="1"/>
      <path d="M260 ${railTop + 4}H1740" stroke="#fff0c4" stroke-opacity=".28" stroke-width="1.2"/>
      ${slotArt}
      <path d="M263 ${xp.y - 5}H1737V${xp.y + xp.h + 6}H263Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="2"/>
      <path d="M272 ${xp.y - 1}H1728V${xp.y + xp.h + 2}H272Z" fill="#080706" stroke="#e2bd70" stroke-opacity=".78" stroke-width="1"/>
      <path d="M278 ${xp.y + 2}H1722" stroke="#fff1c5" stroke-opacity=".25" stroke-width="1"/>
      <path d="M1000 ${xp.y - 8}l10 10-10 10-10-10z" fill="url(#gold)" stroke="#120c07" stroke-width="1.5"/>
      <path d="M239 ${railTop + 22}l13 -8v18zM1761 ${railTop + 22}l-13 -8v18z" fill="url(#gold)" stroke="#110b07" stroke-width="2"/>
      ${orb(lifeOrb.cx, cy, 'health')}
      ${orb(manaOrb.cx, cy, 'resource')}
      <circle cx="${lifeOrb.cx}" cy="${cy}" r="99" fill="none" stroke="#fff0c2" stroke-opacity=".22" stroke-width="1"/>
      <circle cx="${manaOrb.cx}" cy="${cy}" r="99" fill="none" stroke="#fff0c2" stroke-opacity=".22" stroke-width="1"/>
      <path d="M${lifeOrb.cx - 92} ${cy + 50}Q${lifeOrb.cx} ${cy + 113} ${lifeOrb.cx + 92} ${cy + 50}" fill="none" stroke="url(#gold)" stroke-width="3"/>
      <path d="M${manaOrb.cx - 92} ${cy + 50}Q${manaOrb.cx} ${cy + 113} ${manaOrb.cx + 92} ${cy + 50}" fill="none" stroke="url(#gold)" stroke-width="3"/>
    </g>
  </svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(cacheKey, url);
  return url;
}

const orbCache = new Map();
export function resourceOrbSvg(fillColor = '#4169e1') {
  const cacheKey = String(fillColor).toLowerCase();
  if (orbCache.has(cacheKey)) return orbCache.get(cacheKey);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="184" height="184" viewBox="0 0 184 184">
    <defs><radialGradient id="liquid" cx=".31" cy=".22"><stop stop-color="${color(fillColor, 1.65)}"/><stop offset=".38" stop-color="${color(fillColor, 1.12)}"/><stop offset=".76" stop-color="${fillColor}"/><stop offset=".94" stop-color="${color(fillColor, 0.68)}"/><stop offset="1" stop-color="${color(fillColor, 0.42)}"/></radialGradient></defs>
    <circle cx="92" cy="92" r="91" fill="url(#liquid)"/>
    <ellipse cx="64" cy="49" rx="31" ry="14" fill="#fff8e4" opacity=".34" transform="rotate(-27 64 49)"/>
    <ellipse cx="120" cy="132" rx="47" ry="16" fill="#080604" opacity=".13" transform="rotate(-20 120 132)"/>
    <path d="M24 114Q92 169 160 108" fill="none" stroke="#fff1d5" stroke-opacity=".12" stroke-width="8"/>
  </svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  orbCache.set(cacheKey, url);
  return url;
}
