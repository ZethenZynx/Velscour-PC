import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { ACTION_BAR_ASSETS, ACTION_BAR_THEMES, actionBarLayout, actionBarSvg } from '../../src/ui/actionbar-theme.mjs';
import { MANA_POOL_COLORS } from '../../src/data/mana-pool-colors.js';

const keys = ['LMB','1','2','3','4','5','6','7','8','9','0','-','=','Z','X','C','V','RMB'];
for (const mode of ['standard', 'compact']) {
  const layout = actionBarLayout(mode, keys.length);
  assert.equal(layout.slots.length, 18, `${mode} layout provides the exact action-bar slot count`);
  assert.ok(layout.slots.every((slot) => slot.w === 77.5 && slot.h === 77.5), `${mode} uses true square reusable slots`);
  assert.ok(layout.slots.every((slot, i, all) => i === 0 || Math.abs((slot.x - all[i - 1].x) - 80.147) < 0.1), `${mode} has narrow, even gaps for all 18 slots`);
  const defaultScale = 1170 / layout.w;
  assert.ok(layout.slots.slice(1).every((slot, i) => {
    const gap = (slot.x - (layout.slots[i].x + layout.slots[i].w)) * defaultScale;
    return gap >= 1 && gap <= 2;
  }), `${mode} gaps render at 1-2 screen pixels at the default 1440x900 HUD scale`);
  assert.equal(layout.slotPanel !== null, mode === 'standard', `${mode} panel geometry is intentionally present or absent`);
}
assert.ok(actionBarLayout('compact').h < actionBarLayout('standard').h, 'compact artwork has a genuinely shorter layout');
const compact = actionBarLayout('compact');
assert.ok(compact.h - (compact.xp.y + compact.xp.h) <= 6, 'compact experience bar sits near the bottom edge');
assert.equal(compact.xp.y - (compact.slots[0].y + compact.slots[0].h), 4, 'compact slots sit directly above the experience bar');
assert.equal(compact.orbs[0].cy + compact.orbs[0].frameR, compact.h, 'compact globes retain their full size and sit on the lower edge');
const standard = actionBarLayout('standard');
assert.ok(standard.h - (standard.xp.y + standard.xp.h) <= 5, 'standard experience bar sits against the bottom frame edge');
assert.equal(standard.slotPanel.y - (standard.slots[0].y + standard.slots[0].h), 2, 'standard slots sit directly above their key panels');
assert.equal(standard.xp.y - (standard.slotPanel.y + standard.slotPanel.h), 3, 'standard key panels sit directly above the experience bar');
assert.equal(standard.orbs[0].cy + standard.orbs[0].frameR, standard.h, 'standard globe frames align with the experience-bar frame at the lower edge');
assert.equal(ACTION_BAR_THEMES.velscour.id, 'velscour', 'all classes currently share a data-driven theme');
assert.equal(Object.keys(ACTION_BAR_THEMES).length, 1, 'future class themes do not duplicate HUD behavior');
for (const orb of actionBarLayout('standard').orbs) assert.ok(orb.r / orb.frameR >= 0.85 && orb.r / orb.frameR <= 0.9, 'colored orb fills 85-90% of its decorative surround');

for (const mode of ['standard', 'compact']) {
  const svg = decodeURIComponent(actionBarSvg({ mode, slotCount: 18 }));
  assert.doesNotMatch(svg, /M235|M247|M255|M264/, `${mode} artwork has no continuous button tray or enclosure`);
  assert.match(svg, /M263/, `${mode} keeps the independent experience-bar frame`);
  assert.doesNotMatch(svg, /<text|LMB|RMB|potion|progress|#4169e1/i, 'dynamic action-bar content is not baked into the background art');
}

assert.deepEqual(Object.keys(ACTION_BAR_ASSETS).sort(), ['keyPanel','orbBezel','primordialFrame','progressEndcap','slotFrame','slotInterior','specialSmite','specialMadness','specialHearth'].sort());
for (const [name, url] of Object.entries(ACTION_BAR_ASSETS)) {
  const file = new URL(url).pathname.split('/').at(-1);
  const info = await stat(new URL(`../../assets/ui/actionbar-theme/${file}`, import.meta.url));
  assert.ok(info.size > (name === 'slotInterior' ? 200 : 8_000) && info.size < 80_000, `${name} is present and production-lightweight`);
}

const hud = await readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../../css/style.css', import.meta.url), 'utf8');
assert.match(hud, /const SLOT_MAP = \[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 'hp', 'mp', 'rejuv', 'fury', 13\]/, 'the four potion slots sit between = and RMB; the removed backtick slot is absent');
assert.match(hud, /assets\/ui\/hud-orb-life\.webp/, 'life globe uses the original repository artwork');
assert.match(hud, /applyManaTexture\(image, `assets\/ui\/hud-orb-mana\.webp/, 'resource globe uses original texture with class recoloring');
assert.match(hud, /cx:154, cy:145\.5, radius:92/, 'life artwork crop follows the historical HUD orb geometry');
assert.match(hud, /cx:115, cy:144, radius:91/, 'mana artwork crop follows the historical HUD orb geometry');
assert.match(html, /id="life-cover"><img id="life-orb-fill"[\s\S]*?class="orb-empty"/);
assert.match(html, /id="mana-cover"><img id="mana-orb-fill"[\s\S]*?class="orb-empty"/);
assert.doesNotMatch(html, /hud-orb-texture|hud-orb-reflection|actionbar-metal-texture|actionbar-rail-left|actionbar-center-flourish/);
assert.doesNotMatch(css, /\.hud-orb-texture|\.hud-orb-reflection|#actionbar-metal-texture|\.actionbar-rail-cap/);
assert.match(hud, /--actionbar-slot-interior[\s\S]*ACTION_BAR_ASSETS\.slotInterior/);
assert.match(css, /\.slot\s*\{[^}]*background-image:\s*var\(--actionbar-slot-interior\)/);
assert.match(css, /\.slot\s*\{[^}]*background-size:\s*100% 100%/);
assert.match(css, /\.slot \.cdtext:empty, \.slot \.count:empty\s*\{\s*display:\s*none/);
assert.match(css, /\.orb-cover\.hud-orb-fill|\.orb-cover \.hud-orb-fill/);
assert.match(css, /\.orb-empty\s*\{[^}]*z-index:\s*2/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.actionbar-shortcut-corner/);
assert.doesNotMatch(css, /body:not\(\.actionbar-keybind-panels\) #minimap-ring/, 'minimap bezel remains visible in compact mode');
assert.match(hud, /ring\.src = ACTION_BAR_ASSETS\.orbBezel/, 'minimap reuses the globe bezel artwork');
assert.match(hud, /Number\(r\.frameScale\) \|\| 1/, 'minimap frame can scale around its transparent aperture without resizing the map');
assert.doesNotMatch(css, /body:not\(\.actionbar-keybind-panels\) #special-actions/, 'special ability labels remain available in both action-bar modes');
assert.match(css, /#special-actions \{ position: absolute; inset: 0;[\s\S]*pointer-events: none/);
assert.match(css, /\.special-btn::before[\s\S]*var\(--actionbar-slot-frame\)/, 'special buttons reuse the primary square slot frame');
assert.match(css, /\.special-btn \.ring-fill \{[^}]*stroke-dasharray: 100/);
assert.doesNotMatch((await readFile(new URL('../../src/ui/layoutcustomizer.js', import.meta.url), 'utf8')), /'special-actions', 'Special ability buttons'/, 'special buttons are not an independent Customize UI element');
assert.match((await readFile(new URL('../../src/ui/hud.js', import.meta.url), 'utf8')), /layoutSpecialActions\(geo\)[\s\S]*?geo\.secondarySlots\[index\]/, 'special buttons follow shared secondary-row geometry');
assert.equal(actionBarLayout('standard').secondarySlots.length, 3);
assert.equal(actionBarLayout('compact').secondarySlots.length, 3);
for (const mode of ['standard','compact']) { const geo=actionBarLayout(mode); geo.secondarySlots.forEach((slot,i)=>{const primary=geo.slots[i+1]; assert.equal(slot.x,primary.x); assert.equal(slot.y+slot.h+4,primary.y); assert.equal(slot.primarySlot,i+1);}); }
assert.match(css, /\.special-btn \.special-status\s*\{[^}]*bottom:\s*3px/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.special-btn \.special-badge\s*\{[^}]*top:\s*3px[^}]*right:\s*4px/);
assert.match(css, /body:not\(\.actionbar-keybind-panels\) \.special-btn \.special-status\s*\{\s*display:\s*none/);
assert.match(hud, /function setSpecialIconAvailability\(button, canActivate, charged = canActivate\)/, 'shared renderer separates activation eligibility from icon coloration');
assert.match(hud, /button\.classList\.toggle\('ready', canActivate\)/, 'functional ready state retains location-based activation eligibility');
assert.match(hud, /setSpecialIconAvailability\(\$\('#madness-btn'\), ready, madCharged\)/, 'MADNESS icon tracks charge separately from its town restriction');
assert.match(hud, /setSpecialIconAvailability\(\$\('#smite-btn'\), sReady, \(c\.smite \|\| 0\) >= 1\)/, 'ultimate icon tracks charge separately from its town restriction');
assert.match(hud, /const hAvailable = hReady && !hChan/, 'Hearthstone is unavailable while its channel is active');
assert.match(hud, /setSpecialIconAvailability\(\$\('#hearth-btn'\), hAvailable, hVal >= 1\)/, 'Hearthstone coloration follows charge while activation remains location-gated');
assert.match(html, /data-icon-state="unavailable"/, 'special icons start safely in their unavailable visual state');
assert.match(css, /\.special-btn \.special-icon\s*\{[^}]*opacity:\s*1;\s*filter:\s*none/);
assert.match(css, /\.special-btn::before\s*\{[^}]*z-index:\s*1/);
assert.match(css, /\.special-btn \.special-icon\s*\{[^}]*z-index:\s*2/);
assert.match(css, /\.special-btn\[data-icon-state="unavailable"\] \.special-icon\s*\{[^}]*grayscale\(1\) brightness\(0\.58\)/);
assert.match(css, /\.special-btn \.special-icon\s*\{[^}]*transition:\s*none/);
assert.doesNotMatch(css, /@keyframes (?:specialJustReadyPop|smiteAimPulse)[^}]*filter:/, 'ready-state effects do not tint or delay the ability artwork');
for (const key of ['specialSmite','specialMadness','specialHearth']) assert.ok(ACTION_BAR_ASSETS[key].includes(`special-${key === 'specialSmite' ? 'ultimate-strike' : key === 'specialMadness' ? 'madness' : 'hearthstone'}.webp`));
assert.equal(Object.keys(MANA_POOL_COLORS).length, 19, 'all existing class resource colors remain defined');

console.log('Action-bar open background, historical textured globes, empty-overlay visibility and both layout modes passed.');
