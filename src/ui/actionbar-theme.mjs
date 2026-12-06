import { manaPoolColor } from '../data/mana-pool-colors.js';

const ASSET_FILES = Object.freeze({
  orbBezel: 'orb-bezel.webp',
  orbGlassTexture: 'orb-glass-texture.webp',
  slotFrame: 'slot-frame.webp',
  keyPanel: 'key-panel.webp',
  railTexture: 'rail-metal-tile.webp',
  railCap: 'rail-left-cap.webp',
  railCenter: 'rail-center-flourish.webp',
  progressEndcap: 'xp-endcap.webp',
  primordialFrame: 'rail-left-cap.webp',
});

const buildId = typeof document === 'undefined' ? '' : document.querySelector('meta[name="velscour-build-id"]')?.content || '';
export const ACTION_BAR_ASSETS = Object.freeze(Object.fromEntries(Object.entries(ASSET_FILES).map(([key, file]) => {
  const path = new URL(`../../assets/ui/actionbar-theme/${file}`, import.meta.url).href;
  return [key, buildId ? `${path}?v=${encodeURIComponent(buildId)}` : path];
})));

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
    assets: ACTION_BAR_ASSETS,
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
  const railTop = compact ? 27 : 55, railBottom = compact ? 144 : 224;
  const xp = compact ? { x: 263, y: 155, w: 1474, h: 17 } : { x: 263, y: 239, w: 1474, h: 17 };
  return {
    w: width, h: height,
    slots: Array.from({ length: slotCount }, (_, i) => ({ x: left + i * (SLOT_W + gap), y: slotY, w: SLOT_W, h: slotH })),
    slotPanel: compact ? null : { y: slotY + slotH + 2, h: 40 },
    orbs: ORB_X.map((cx) => ({ cx, cy: compact ? 122 : 148, r: 92, frameR: 110 })),
    rail: { x: 235, y: railTop, w: 1530, h: railBottom - railTop + 8 },
    ornaments: {
      capY: railTop + 1, capH: compact ? 22 : 26, capW: compact ? 48 : 56,
      centerY: railTop - (compact ? 12 : 15), centerW: compact ? 52 : 62, centerH: compact ? 30 : 34,
    },
    xp,
    barTop: compact ? 28 : 56,
    xpCompact: xp,
  };
}

export function actionBarSvg({ mode = 'standard', slotCount = 18, themeId = 'velscour' } = {}) {
  const theme = ACTION_BAR_THEMES[themeId] || ACTION_BAR_THEMES.velscour;
  const cacheKey = `${theme.id}|${mode}|${slotCount}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const layout = actionBarLayout(mode, slotCount), compact = mode === 'compact';
  const xp = layout.xp;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="${layout.h}" viewBox="0 0 2000 ${layout.h}" preserveAspectRatio="none">
    <defs>
      <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#d1ad70"/><stop offset=".08" stop-color="#41311f"/><stop offset=".22" stop-color="#17110b"/><stop offset=".62" stop-color="#281d12"/><stop offset=".88" stop-color="#715436"/><stop offset="1" stop-color="#130e09"/></linearGradient>
      <linearGradient id="edge" x2="1" y2="1"><stop stop-color="#e9c982"/><stop offset=".18" stop-color="#795b36"/><stop offset=".5" stop-color="#24190f"/><stop offset=".82" stop-color="#b38a51"/><stop offset="1" stop-color="#f2d698"/></linearGradient>
      <linearGradient id="gold" x2="0" y2="1"><stop stop-color="#f4dfa5"/><stop offset=".38" stop-color="#b98542"/><stop offset="1" stop-color="#543718"/></linearGradient>
      <linearGradient id="recess" x2="0" y2="1"><stop stop-color="#1a1712"/><stop offset=".55" stop-color="#070706"/><stop offset="1" stop-color="#201810"/></linearGradient>
    </defs>
    <g aria-hidden="true">
      <path d="M235 ${layout.rail.y + 13}Q235 ${layout.rail.y} 254 ${layout.rail.y}H1746Q1765 ${layout.rail.y} 1765 ${layout.rail.y + 13}V${layout.rail.y + layout.rail.h - 11}Q1765 ${layout.rail.y + layout.rail.h} 1746 ${layout.rail.y + layout.rail.h}H254Q235 ${layout.rail.y + layout.rail.h} 235 ${layout.rail.y + layout.rail.h - 11}Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="3"/>
      <path d="M247 ${layout.rail.y + 10}H1753V${layout.rail.y + layout.rail.h - 10}H247Z" fill="url(#recess)" stroke="#d1ac70" stroke-opacity=".48" stroke-width="1.2"/>
      <path d="M255 ${layout.rail.y + 15}H1745M255 ${layout.rail.y + layout.rail.h - 15}H1745" stroke="#f2d99e" stroke-opacity=".38" stroke-width="1"/>
      <path d="M264 ${layout.rail.y + 4}H1736M264 ${layout.rail.y + layout.rail.h - 4}H1736" stroke="#fff0c4" stroke-opacity=".24" stroke-width="1.2"/>
      <path d="M239 ${layout.rail.y + 24}l14 -9v18zM1761 ${layout.rail.y + 24}l-14 -9v18z" fill="url(#gold)" stroke="#110b07" stroke-width="1.5"/>
      <path d="M263 ${xp.y - 5}H1737V${xp.y + xp.h + 6}H263Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="2"/>
      <path d="M272 ${xp.y - 1}H1728V${xp.y + xp.h + 2}H272Z" fill="#080706" stroke="#e2bd70" stroke-opacity=".78" stroke-width="1"/>
      <path d="M278 ${xp.y + 2}H1722" stroke="#fff1c5" stroke-opacity=".25" stroke-width="1"/>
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
    <defs>
      <radialGradient id="liquid" cx=".31" cy=".22"><stop stop-color="${color(fillColor, 1.55)}"/><stop offset=".32" stop-color="${color(fillColor, 1.2)}"/><stop offset=".72" stop-color="${fillColor}"/><stop offset=".93" stop-color="${color(fillColor, 0.72)}"/><stop offset="1" stop-color="${color(fillColor, 0.45)}"/></radialGradient>
      <linearGradient id="glass" x2=".08" y2="1"><stop stop-color="#fff" stop-opacity=".12"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#100b08" stop-opacity=".1"/><stop offset="1" stop-color="#050404" stop-opacity=".28"/></linearGradient>
    </defs>
    <circle cx="92" cy="92" r="91" fill="url(#liquid)"/>
    <ellipse cx="62" cy="42" rx="29" ry="10" fill="#fff8e4" opacity=".35" transform="rotate(-26 62 42)"/>
    <ellipse cx="61" cy="48" rx="19" ry="4" fill="#fff" opacity=".22" transform="rotate(-26 61 48)"/>
    <path d="M17 86Q48 62 71 70M107 124Q133 106 165 112" fill="none" stroke="#fff8e3" stroke-opacity=".16" stroke-width="1.2"/>
    <path d="M18 108Q36 126 55 119M130 67Q151 76 160 95" fill="none" stroke="#090705" stroke-opacity=".2" stroke-width="3"/>
    <circle cx="92" cy="92" r="91" fill="url(#glass)"/>
  </svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  orbCache.set(cacheKey, url);
  return url;
}
