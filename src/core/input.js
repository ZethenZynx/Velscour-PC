// Keyboard and mouse input for the PC edition.
import { G, saveSettings } from '../state.js';
import { camera } from './view.js';
import { clamp } from './util.js';
import { developerRecordingActive, recordDeveloperEvent } from './developer-session.js';

const GAME_KEYS = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);

export const KEY_BINDING_ACTIONS = [
  { id: 'moveUp', label: 'Move up', section: 'Movement', defaultKey: 'KeyW', aliases: ['KeyW', 'ArrowUp'] },
  { id: 'moveDown', label: 'Move down', section: 'Movement', defaultKey: 'KeyS', aliases: ['KeyS', 'ArrowDown'] },
  { id: 'moveLeft', label: 'Move left', section: 'Movement', defaultKey: 'KeyA', aliases: ['KeyA', 'ArrowLeft'] },
  { id: 'moveRight', label: 'Move right', section: 'Movement', defaultKey: 'KeyD', aliases: ['KeyD', 'ArrowRight'] },
  ...[
    ['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'], ['Digit6', '6'],
    ['Digit7', '7'], ['Digit8', '8'], ['Digit9', '9'], ['Digit0', '0'], ['Minus', '-'], ['Equal', '='],
  ].map(([defaultKey, label], i) => ({ id: `skill${i + 1}`, label: `Skill bar slot ${label}`, section: 'Skills', defaultKey, aliases: [defaultKey] })),
  { id: 'inventory', label: 'Inventory', section: 'Interface', defaultKey: 'KeyI', aliases: ['KeyI'] },
  { id: 'character', label: 'Character', section: 'Interface', defaultKey: 'KeyC', aliases: ['KeyC'] },
  { id: 'skillTree', label: 'Mastery', section: 'Interface', defaultKey: 'KeyK', aliases: ['KeyK'] },
  { id: 'talents', label: 'Aptitude', section: 'Interface', defaultKey: 'KeyT', aliases: ['KeyT'] },
  { id: 'questLog', label: 'Journal', section: 'Interface', defaultKey: 'KeyQ', aliases: ['KeyQ'] },
  { id: 'legacy', label: 'Legacy', section: 'Interface', defaultKey: 'KeyY', aliases: ['KeyY'] },
  { id: 'velscourContact', label: 'Velscour', section: 'Interface', defaultKey: 'KeyB', aliases: ['KeyB'] },
  { id: 'hearth', label: 'Hearthstone', section: 'Interface', defaultKey: 'KeyH', aliases: ['KeyH'] },
  { id: 'automap', label: 'Toggle map', section: 'Interface', defaultKey: 'Tab', aliases: ['Tab', 'KeyM'] },
  { id: 'madness', label: 'Unleash madness', section: 'Interface', defaultKey: 'KeyG', aliases: ['KeyG'] },
  { id: 'smite', label: 'Toggle Smite', section: 'Interface', defaultKey: 'KeyF', aliases: ['KeyF'] },
  { id: 'healthPotion', label: 'Health potion', section: 'Potions', defaultKey: 'KeyZ', aliases: ['KeyZ'] },
  { id: 'manaPotion', label: 'Mana potion', section: 'Potions', defaultKey: 'KeyX', aliases: ['KeyX'] },
  { id: 'rejuvenationPotion', label: 'Rejuvenation potion', section: 'Potions', defaultKey: 'KeyR', aliases: ['KeyR'] },
  { id: 'furyPotion', label: 'Fury potion', section: 'Potions', defaultKey: 'KeyV', aliases: ['KeyV'] },
  { id: 'help', label: 'How to Play', section: 'Interface', defaultKey: 'F12', aliases: ['F1'] },
];
const ACTION_BY_ALIAS = new Map(KEY_BINDING_ACTIONS.flatMap((action) => action.aliases.map((code) => [code, action.id])));
const ACTION_BY_ID = new Map(KEY_BINDING_ACTIONS.map((action) => [action.id, action]));
let lastDiagnosticDragSampleAt = 0;
function pointerTile(x, y) {
  try { const tile = camera.screenToTile(x, y); return Array.isArray(tile) ? tile.map((value) => Number(Number(value).toFixed(3))) : null; }
  catch { return null; }
}
const currentBinding = (action) => {
  const item = ACTION_BY_ID.get(action);
  const saved = G.settings.keybinds && G.settings.keybinds[action];
  if (G.settings.keybinds && Object.prototype.hasOwnProperty.call(G.settings.keybinds, action)) return typeof saved === 'string' && saved ? saved : null;
  return item ? item.defaultKey : null;
};
const resolveCode = (code) => {
  const action = ACTION_BY_ALIAS.get(code);
  return action ? currentBinding(action) : code;
};
export const keyBindingLabel = (code) => {
  if (!code) return 'Unbound';
  const special = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', Space: 'Space', Tab: 'Tab', Escape: 'Esc', Backspace: 'Backspace', PageUp: 'Page Up', PageDown: 'Page Down', Home: 'Home', End: 'End' };
  if (special[code]) return special[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  if (/^F\d+$/.test(code)) return code;
  return code.replace(/([A-Z])/g, ' $1').trim();
};
export const getKeyBinding = (action) => currentBinding(action);
export function keyBindingConflict(action) {
  const item = ACTION_BY_ID.get(action), code = currentBinding(action);
  if (!item) return null;
  if (code) {
    const other = KEY_BINDING_ACTIONS.find((entry) => entry.id !== action && currentBinding(entry.id) === code);
    if (other) return { code, label: other.label };
    if (G.char?.macros?.some((macro) => macro.key === code)) return { code, label: 'a character macro' };
  }
  return null;
}
export function setKeyBinding(action, code) {
  if (!ACTION_BY_ID.has(action) || (code !== null && (typeof code !== 'string' || !code))) return false;
  const previous = currentBinding(action);
  const other = code ? KEY_BINDING_ACTIONS.find((item) => item.id !== action && currentBinding(item.id) === code) : null;
  const next = { ...(G.settings.keybinds || {}), [action]: code };
  if (other) next[other.id] = previous;
  G.settings.keybinds = next;
  saveSettings();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('velscour:keybindings-changed'));
  return true;
}
export function resetKeyBindings() {
  G.settings.keybinds = {};
  saveSettings();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('velscour:keybindings-changed'));
}

export const input = {
  keys: new Set(),
  pressed: new Set(),
  mouse: { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false, inside: true },
  lastPointerType: 'mouse',
  enabled: true,

  down(code) { return this.keys.has(resolveCode(code)); },
  consume(code) {
    const resolved = resolveCode(code);
    if (this.pressed.has(resolved)) { this.pressed.delete(resolved); return true; }
    return false;
  },
  consumeRaw(code) {
    if (this.pressed.has(code)) { this.pressed.delete(code); return true; }
    return false;
  },
  consumeAction(action) {
    const code = currentBinding(action);
    if (!code) return false;
    // Preserve existing per-character macro assignments if a new default collides.
    if (G.char?.macros?.some((macro) => macro.key === code)) return false;
    if (KEY_BINDING_ACTIONS.some((item) => item.id !== action && currentBinding(item.id) === code)) return false;
    return this.consumeRaw(code);
  },
  endFrame() {
    this.pressed.clear();
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
  },
  reset() {
    this.keys.clear(); this.pressed.clear();
    this.mouse.left = this.mouse.right = false;
    this.mouse.leftPressed = this.mouse.rightPressed = false;
  },
};

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export function initInput(canvas) {
  window.addEventListener('keydown', (e) => {
    // Floating chat controls are DOM UI, not gameplay input. In particular, don't
    // let movement or skill keys pressed over the window reach the game loop.
    if ((e.code !== 'Escape' && e.target?.closest?.('.game-chat')) ||
        (e.code !== 'Escape' && document.querySelector('#game-chat:not(.hidden):not(.gc-faded):hover'))) return;
    if (isTyping(e) && e.code !== 'Escape') return;
    const mapped = KEY_BINDING_ACTIONS.some((action) => currentBinding(action.id) === e.code);
    const macroBound = G.char && G.char.macros && G.char.macros.some((macro) => macro.key === e.code);
    if ((GAME_KEYS.has(e.code) || mapped || macroBound) && G.mode === 'game') e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
    if (!e.repeat && developerRecordingActive() && (GAME_KEYS.has(e.code) || mapped || macroBound || e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
      recordDeveloperEvent('input-key-down', { code: e.code, repeat: false, shift: !!e.shiftKey, ctrl: !!e.ctrlKey, alt: !!e.altKey, keyCount: input.keys.size }, 'input');
    }
  });
  window.addEventListener('keyup', (e) => {
    const wasDown = input.keys.delete(e.code);
    if (wasDown && developerRecordingActive() && (GAME_KEYS.has(e.code) || ACTION_BY_ALIAS.has(e.code) || e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
      recordDeveloperEvent('input-key-up', { code: e.code, shift: !!e.shiftKey, keyCount: input.keys.size }, 'input');
    }
  });
  window.addEventListener('blur', () => {
    if (developerRecordingActive() && (input.keys.size || input.mouse.left || input.mouse.right)) recordDeveloperEvent('input-focus-reset', { keys: [...input.keys], leftMouse: input.mouse.left, rightMouse: input.mouse.right }, 'input');
    input.reset();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') input.reset();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => { if (G.mode === 'game') e.preventDefault(); });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (G.cine) return;
    if (G.tapHook && G.tapHook(e.clientX, e.clientY, e)) { e.preventDefault(); return; }
    input.mouse.x = e.clientX; input.mouse.y = e.clientY;
    if (e.button === 0) { input.mouse.left = true; input.mouse.leftPressed = true; }
    if (e.button === 2) { input.mouse.right = true; input.mouse.rightPressed = true; }
    if (developerRecordingActive() && (e.button === 0 || e.button === 2)) recordDeveloperEvent('input-mouse-down', { button: e.button === 0 ? 'left' : 'right', x: Number(e.clientX.toFixed(1)), y: Number(e.clientY.toFixed(1)), worldTile: pointerTile(e.clientX, e.clientY), shift: !!e.shiftKey, ctrl: !!e.ctrlKey, alt: !!e.altKey }, 'input');
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    input.mouse.x = e.clientX; input.mouse.y = e.clientY; input.mouse.inside = true;
    const now = developerRecordingActive() ? performance.now() : 0;
    if (now && (input.mouse.left || input.mouse.right) && now - lastDiagnosticDragSampleAt >= 100) {
      lastDiagnosticDragSampleAt = now;
      recordDeveloperEvent('input-mouse-drag-sample', { x: Number(e.clientX.toFixed(1)), y: Number(e.clientY.toFixed(1)), worldTile: pointerTile(e.clientX, e.clientY), left: input.mouse.left, right: input.mouse.right, shift: input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') }, 'input');
    }
  });
  const releaseMouseButton = (button) => {
    // Preserve the one-frame press edge until controls.update consumes it. A
    // fast click can complete between RAF ticks; clearing *Pressed* here drops it.
    if (button === 0) input.mouse.left = false;
    else if (button === 2) input.mouse.right = false;
  };
  const up = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const wasDown = e.button === 0 ? input.mouse.left : e.button === 2 ? input.mouse.right : false;
    releaseMouseButton(e.button);
    if (wasDown && developerRecordingActive()) recordDeveloperEvent('input-mouse-up', { button: e.button === 0 ? 'left' : 'right', x: Number(e.clientX.toFixed(1)), y: Number(e.clientY.toFixed(1)), worldTile: pointerTile(e.clientX, e.clientY), shift: !!e.shiftKey, ctrl: !!e.ctrlKey, alt: !!e.altKey }, 'input');
  };
  canvas.addEventListener('pointerup', up);
  // Capture the release before UI handlers can stop propagation. Pointer capture
  // normally routes this to the canvas, but cancellation/focus changes can end it
  // elsewhere (or without a pointerup at all).
  window.addEventListener('pointerup', up, true);
  const cancel = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (e.type === 'pointercancel') {
      input.mouse.left = input.mouse.leftPressed = false;
      input.mouse.right = input.mouse.rightPressed = false;
    } else if (e.type === 'lostpointercapture' && Number.isFinite(e.buttons)) {
      if (!(e.buttons & 1)) input.mouse.left = false;
      if (!(e.buttons & 2)) input.mouse.right = false;
    } else if (e.button === 0 || e.button === 2) releaseMouseButton(e.button);
    else {
      input.mouse.left = input.mouse.leftPressed = false;
      input.mouse.right = input.mouse.rightPressed = false;
    }
  };
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  window.addEventListener('pointercancel', cancel, true);
  // Compatibility release path for browsers or embedded views that deliver a
  // mouseup without its corresponding PointerEvent.
  window.addEventListener('mouseup', up, true);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') input.mouse.inside = false; });

  let saveTimer = null;
  const debouncedSaveSettings = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; saveSettings(); }, 300);
  };
  window.addEventListener('wheel', (e) => {
    if (G.mode !== 'game') return;
    const target = e.target;
    if (target && target.closest && target.closest('.panel, .dialog-box, .screen, select, textarea, input')) return;
    let el = target;
    while (el && el !== document.body && el !== document.documentElement && el !== canvas) {
      if (el.scrollHeight > el.clientHeight + 1) {
        const style = window.getComputedStyle(el);
        if (style.overflowY === 'auto' || style.overflowY === 'scroll') return;
      }
      el = el.parentElement;
    }
    e.preventDefault();
    const dy = clamp(e.deltaMode === 1 ? e.deltaY * 33 : (e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY), -300, 300);
    const factor = Math.exp(-dy * 0.001);
    const current = G.settings.zoom || 1;
    const next = clamp(Math.round(current * factor * 100) / 100, 0.7, 1.6);
    if (Math.abs(next - current) > 0.001) {
      G.settings.zoom = next;
      camera.computeZoom();
      debouncedSaveSettings();
    }
  }, { passive: false });
}
