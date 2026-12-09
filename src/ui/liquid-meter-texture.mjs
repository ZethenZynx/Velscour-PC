import { manaPoolColor } from '../data/mana-pool-colors.js';
import { recolorManaPixels } from './mana-pool-texture.mjs';

// Reuse a narrow, central strip of the original globe liquid. It excludes the
// metal bezel, then cover-scales without distorting the painted surface.
const STRIP = Object.freeze({ x: 75, y: 110, w: 120, h: 76 });
const images = new Map(), textures = new Map(), pending = new Map();

function sourceImage(src) {
  if (!images.has(src)) images.set(src, new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Liquid meter artwork failed to load: ${src}`));
    image.src = src;
  }));
  return images.get(src);
}

/** Apply cached painted globe liquid to a horizontal HUD meter without its bezel. */
export async function applyLiquidMeterTexture(element, src, { classId = 'wizard', color = null, tint = false } = {}) {
  if (!element || typeof Image === 'undefined') return false;
  const resolvedColor = tint ? (/^#[\da-f]{6}$/i.test(String(color || '')) ? color : manaPoolColor(classId)) : 'original';
  const key = `${src}|${resolvedColor}`;
  if (textures.has(key)) { element.style.backgroundImage = `url("${textures.get(key)}")`; return true; }
  if (!pending.has(key)) pending.set(key, (async () => {
    const image = await sourceImage(src);
    const canvas = document.createElement('canvas');
    canvas.width = STRIP.w; canvas.height = STRIP.h;
    const context = canvas.getContext('2d', { willReadFrequently: tint });
    context.drawImage(image, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 0, 0, STRIP.w, STRIP.h);
    if (tint) {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      recolorManaPixels(pixels.data, canvas.width, canvas.height, resolvedColor,
        { cx: canvas.width / 2, cy: canvas.height / 2, radius: Math.max(canvas.width, canvas.height) });
      context.putImageData(pixels, 0, 0);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!blob) throw new Error('Could not create cached liquid meter artwork');
    const url = URL.createObjectURL(blob);
    textures.set(key, url);
    return url;
  })().finally(() => pending.delete(key)));
  try {
    const url = await pending.get(key);
    if (element.isConnected) element.style.backgroundImage = `url("${url}")`;
    return true;
  } catch (error) {
    console.warn('[liquid meter texture]', error);
    return false;
  }
}
