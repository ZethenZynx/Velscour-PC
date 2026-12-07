// Resolution-aware display preferences. Values are applied only to UI layers;
// the game canvas, camera and world rendering are deliberately untouched.
export const DISPLAY_PRESETS = Object.freeze([
  ['automatic', 'Automatic', 1920, 1080],
  ['720p', '720p', 1280, 720],
  ['1080p', '1080p', 1920, 1080],
  ['1440p', '1440p', 2560, 1440],
  ['4k', '4K', 3840, 2160],
  ['5k', '5K', 5120, 2880],
  ['ultrawide-1080p', 'Ultrawide 1080p', 2560, 1080],
  ['ultrawide-1440p', 'Ultrawide 1440p', 3440, 1440],
  ['super-ultrawide', 'Super Ultrawide', 5120, 1440],
  ['custom', 'Custom', 0, 0],
]);

export const DISPLAY_SCALING_DEFAULTS = Object.freeze({ displayPreset: 'automatic', interfaceScale: 100, interfaceFontScale: 100 });

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));

export function normalizeDisplayScaling(settings = {}) {
  const preset = DISPLAY_PRESETS.some(([id]) => id === settings.displayPreset) ? settings.displayPreset : 'automatic';
  return {
    displayPreset: preset,
    interfaceScale: Math.round(clamp(Number(settings.interfaceScale) || 100, 75, 135)),
    interfaceFontScale: Math.round(clamp(Number(settings.interfaceFontScale) || 100, 80, 135)),
  };
}

/** Resolve a scale and layout hint from CSS viewport dimensions (already reflect browser zoom/OS scaling). */
export function resolveDisplayScaling(settings = {}, viewport = {}) {
  const normalized = normalizeDisplayScaling(settings);
  const width = Math.max(320, Number(viewport.width) || 1280);
  const height = Math.max(320, Number(viewport.height) || 720);
  const aspect = width / height;
  const preset = DISPLAY_PRESETS.find(([id]) => id === normalized.displayPreset) || DISPLAY_PRESETS[0];
  let scale;
  if (preset[0] === 'custom') scale = normalized.interfaceScale / 100;
  else if (preset[0] === 'automatic') {
    // CSS viewport dimensions account for browser zoom and OS display scaling;
    // DPR is diagnostic only and is not multiplied in a second time.
    scale = clamp(Math.sqrt(height / 1080), 0.78, 1.16);
    if (viewport.fullscreen && height < 800) scale = Math.max(scale, 0.84);
  } else {
    scale = clamp(Math.sqrt(preset[3] / 1080), 0.78, 1.16);
  }
  return {
    scale: Math.round(scale * 1000) / 1000,
    fontScale: preset[0] === 'custom' ? normalized.interfaceFontScale / 100 : 1,
    layout: aspect >= 2.15 ? 'ultrawide' : height < 760 || width < 1100 ? 'compact' : 'standard',
    width, height, aspect,
    devicePixelRatio: clamp(Number(viewport.devicePixelRatio) || 1, 0.5, 5),
    fullscreen: !!viewport.fullscreen,
  };
}

export function applyDisplayScaling(settings = {}, doc = globalThis.document, win = globalThis.window) {
  if (!doc?.documentElement) return resolveDisplayScaling(settings);
  const result = resolveDisplayScaling(settings, {
    width: win?.innerWidth,
    height: win?.innerHeight,
    devicePixelRatio: win?.devicePixelRatio,
    fullscreen: !!doc.fullscreenElement,
  });
  const root = doc.documentElement;
  root.style.setProperty('--interface-scale', String(result.scale));
  root.style.setProperty('--interface-font-scale', String(result.fontScale));
  root.dataset.displayLayout = result.layout;
  root.dataset.displayPreset = normalizeDisplayScaling(settings).displayPreset;
  const status = doc.querySelector('[data-display-scale-status]');
  if (status) status.textContent = `${Math.round(result.scale * 100)}% interface · ${Math.round(result.fontScale * 100)}% fonts · ${result.layout} layout`;
  if (typeof win?.CustomEvent === 'function') win.dispatchEvent(new win.CustomEvent('velscour-display-scaling'));
  return result;
}

/** Register inexpensive recalculation on display changes, never per frame. */
export function watchDisplayScaling(getSettings, win = globalThis.window, doc = globalThis.document) {
  if (!win || !doc) return () => {};
  let queued = false;
  const update = () => {
    if (queued) return;
    queued = true;
    const run = () => { queued = false; applyDisplayScaling(getSettings(), doc, win); };
    if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(run); else run();
  };
  let media = null;
  let onDensityChange = null;
  const watchDensity = () => {
    if (media && onDensityChange) media.removeEventListener?.('change', onDensityChange);
    media = win.matchMedia?.(`(resolution: ${win.devicePixelRatio || 1}dppx)`);
    onDensityChange = () => { watchDensity(); update(); };
    media?.addEventListener?.('change', onDensityChange, { once: true });
  };
  win.addEventListener('resize', update, { passive: true });
  win.addEventListener('orientationchange', update, { passive: true });
  win.addEventListener('fullscreenchange', update);
  doc.addEventListener('fullscreenchange', update);
  win.visualViewport?.addEventListener('resize', update, { passive: true });
  watchDensity();
  update();
  return () => {
    win.removeEventListener('resize', update);
    win.removeEventListener('orientationchange', update);
    win.removeEventListener('fullscreenchange', update);
    doc.removeEventListener('fullscreenchange', update);
    win.visualViewport?.removeEventListener('resize', update);
    if (media && onDensityChange) media.removeEventListener?.('change', onDensityChange);
  };
}
