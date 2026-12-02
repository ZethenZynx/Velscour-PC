// CPU rasterization for the Keep's Sacred Flame. Coordinates and the noise
// lattice are prepared once per scale so animation frames avoid per-pixel
// floor/smoothstep work while producing the same RGBA pixels.
const FIRE_NOISE = (() => {
  const values = new Float32Array(4096);
  let seed = 90210;
  for (let i = 0; i < values.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    values[i] = seed / 4294967296;
  }
  return values;
})();

const FW = 54, FH = 72, FB = 12;
const FIRE_STEPS = [[6,52,28,215],[12,104,42,255],[34,178,64,255],[112,234,86,255],[206,255,128,255],[255,252,216,255]];
let geometry = null;

function axis(value, indexes, blends, at) {
  const floor = Math.floor(value), fraction = value - floor;
  indexes[at] = floor;
  blends[at] = fraction * fraction * (3 - 2 * fraction);
}

function noiseAt(xi, xu, yi, yu) {
  const row = (yi & 63) << 6, x = xi & 63;
  const a = FIRE_NOISE[row | x], b = FIRE_NOISE[row | ((x + 1) & 63)];
  const c = FIRE_NOISE[((row + 64) & 4095) | x], d = FIRE_NOISE[((row + 64) & 4095) | ((x + 1) & 63)];
  return (a + (b - a) * xu) * (1 - yu) + (c + (d - c) * xu) * yu;
}

function geometryFor(k) {
  if (geometry && Math.abs(k - geometry.k) < 0.02) return geometry;
  const rows = FH + FB;
  const rowH = new Float64Array(rows), rowHH = new Float64Array(rows), rowW = new Float64Array(rows);
  const xAI = new Int16Array(FW), xAU = new Float64Array(FW), xBI = new Int16Array(FW), xBU = new Float64Array(FW);
  const w0 = 0.273 * Math.min(1, 1.3 / k), e0 = w0 * FW / 2 / FH;
  for (let px = 0; px < FW; px++) {
    axis(px * 0.17, xAI, xAU, px);
    axis(px * 0.39 + 11, xBI, xBU, px);
  }
  for (let py = 0; py < rows; py++) {
    const h = (FH - 1 - py) / FH;
    rowH[py] = h; rowHH[py] = Math.max(0, h);
    rowW[py] = h < 0 ? w0 : h < 0.12 ? w0 + (0.44 - w0) * h / 0.12 : Math.pow((1 - h) / 0.88, 0.9) * 0.44;
  }
  geometry = { k, rows, rowH, rowHH, rowW, xAI, xAU, xBI, xBU, w0, e0,
    swayYI: new Int16Array(rows), swayYU: new Float64Array(rows),
    yAI: new Int16Array(rows), yAU: new Float64Array(rows), yBI: new Int16Array(rows), yBU: new Float64Array(rows) };
  return geometry;
}

/** Fill the existing ImageData buffer for one 20 Hz Sacred Flame animation step. */
export function rasterizeSacredFlame(data, k, step) {
  const g = geometryFor(k), ts = step / 20;
  for (let py = 0; py < g.rows; py++) {
    axis(g.rowH[py] * 3.2 + ts * 0.9, g.swayYI, g.swayYU, py);
    axis(py * 0.12 + ts * 5.4, g.yAI, g.yAU, py);
    axis(py * 0.27 + ts * 9.5, g.yBI, g.yBU, py);
  }
  for (let py = 0; py < g.rows; py++) {
    const h = g.rowH[py], hh = g.rowHH[py], width = g.rowW[py];
    const sway = (noiseAt(g.swayYI[py], g.swayYU[py], 7, 0.3 * 0.3 * (3 - 2 * 0.3)) - 0.5) * 0.3 * hh;
    for (let px = 0; px < FW; px++) {
      const o = (py * FW + px) * 4, u = (px + 0.5) / FW - 0.5;
      const a = Math.abs(u - sway) / (width + 0.001), q = h < 0 ? Math.hypot(a, h / g.e0) : a;
      let intensity = 0;
      if (q < 1.3) {
        intensity = (1 - q) * (1.2 - hh * 0.78)
          + (noiseAt(g.xAI[px], g.xAU[px], g.yAI[py], g.yAU[py]) * 0.62
            + noiseAt(g.xBI[px], g.xBU[px], g.yBI[py], g.yBU[py]) * 0.38 - 0.5)
            * (h < 0 ? 0.3 : 0.42 + h * 1.05)
          + ((px + py) & 1) * 0.045;
      }
      const index = intensity < 0.17 ? -1 : intensity < 0.31 ? 0 : intensity < 0.46 ? 1 : intensity < 0.63 ? 2 : intensity < 0.82 ? 3 : intensity < 1 ? 4 : 5;
      const color = index < 0 ? null : FIRE_STEPS[index];
      if (!color) { data[o + 3] = 0; continue; }
      data[o] = color[0]; data[o + 1] = color[1]; data[o + 2] = color[2]; data[o + 3] = color[3];
    }
  }
  return data;
}

export const SACRED_FIRE_DIMENSIONS = Object.freeze({ width: FW, bodyHeight: FH, height: FH + FB, stepRate: 20 });
