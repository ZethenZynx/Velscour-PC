import { manaPoolColor } from '../data/mana-pool-colors.js';

const ASSET_FILES = Object.freeze({
  orbBezel: 'orb-bezel-gritty.webp',
  slotFrame: 'slot-frame-gritty.webp',
  // Historical 55×55 empty slot interior cropped from hud.webp at 8f9d0d9f.
  slotInterior: 'slot-interior-original.webp',
  keyPanel: 'key-panel-gritty.webp',
  progressEndcap: 'xp-endcap.webp',
  primordialFrame: 'orb-bezel-gritty.webp',
  specialSmite: 'special-ultimate-strike.webp',
  specialMadness: 'special-madness.webp',
  specialHearth: 'special-hearthstone.webp',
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
    metal: '#555653',
    gold: '#b59a63',
    shadow: '#08090a',
    standardHeight: 296,
    compactHeight: 244,
    assets: ACTION_BAR_ASSETS,
  }),
});

const SLOT_W = 77.5;
const SECONDARY_ROW_GAP = 20;
const SPECIAL_ABILITY_COUNT = 3;
const ORB_X = Object.freeze([154, 1846]);
const cache = new Map();

export function actionBarLayout(mode = 'standard', slotCount = 18) {
  const compact = mode === 'compact';
  const width = 2000, height = compact ? 244 : 296;
  const left = 280, right = 1720, usable = right - left;
  const gap = (usable - slotCount * SLOT_W) / Math.max(1, slotCount - 1);
  const slotH = SLOT_W;
  const xp = compact ? { x: 263, y: height - 23, w: 1474, h: 17 } : { x: 263, y: height - 22, w: 1474, h: 17 };
  const slotY = compact ? xp.y - slotH - 4 : xp.y - slotH - 48;
  const slots = Array.from({ length: slotCount }, (_, i) => ({ x: left + i * (SLOT_W + gap), y: slotY, w: SLOT_W, h: slotH }));
  return {
    w: width, h: height,
    slots,
    secondarySlots: Array.from({ length: Math.min(SPECIAL_ABILITY_COUNT, Math.max(0, slotCount - 1)) }, (_, index) => {
      const slot = slots[index + 1];
      return { x: slot.x, y: slot.y - slot.h - SECONDARY_ROW_GAP, w: slot.w, h: slot.h, primarySlot: index + 1 };
    }),
    slotPanel: compact ? null : { y: slotY + slotH + 2, h: 43 },
    orbs: ORB_X.map((cx) => ({ cx, cy: compact ? 126 : height - 118, r: 102, frameR: 118 })),
    xp,
    barTop: compact ? 28 : 56,
    xpCompact: xp,
  };
}

export function actionBarSvg({ mode = 'standard', slotCount = 18, themeId = 'velscour' } = {}) {
  const theme = ACTION_BAR_THEMES[themeId] || ACTION_BAR_THEMES.velscour;
  const cacheKey = `${theme.id}|${mode}|${slotCount}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const layout = actionBarLayout(mode, slotCount);
  const xp = layout.xp;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="${layout.h}" viewBox="0 0 2000 ${layout.h}" preserveAspectRatio="none">
    <defs>
      <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#8e8980"/><stop offset=".08" stop-color="#292b2c"/><stop offset=".22" stop-color="#0a0c0e"/><stop offset=".62" stop-color="#181b1d"/><stop offset=".88" stop-color="#43413b"/><stop offset="1" stop-color="#090b0d"/></linearGradient>
      <linearGradient id="edge" x2="1" y2="1"><stop stop-color="#b0a48c"/><stop offset=".18" stop-color="#615c51"/><stop offset=".5" stop-color="#17191a"/><stop offset=".82" stop-color="#746b57"/><stop offset="1" stop-color="#c3b38e"/></linearGradient>
    </defs>
    <g aria-hidden="true">
      <path d="M263 ${xp.y - 5}H1737V${xp.y + xp.h + 6}H263Z" fill="url(#metal)" stroke="url(#edge)" stroke-width="2"/>
      <path d="M272 ${xp.y - 1}H1728V${xp.y + xp.h + 2}H272Z" fill="#080a0b" stroke="#947f58" stroke-opacity=".56" stroke-width="1"/>
      <path d="M278 ${xp.y + 2}H1722" stroke="#d1c3a7" stroke-opacity=".18" stroke-width="1"/>
    </g>
  </svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(cacheKey, url);
  return url;
}
