/** Keep a Phobos wall's original scale and ground anchor while cutting away its middle half. */
export function phobosReducedWallGeometry(rect, scale = 1) {
  if (!rect || !Number.isFinite(rect.h) || rect.h <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
  const section = rect.h * 0.25;
  return {
    yOffset: rect.h * 0.5 * scale,
    height: rect.h * 0.5 * scale,
    sections: [
      { sy: rect.sy, h: section, dy: 0 },
      { sy: rect.sy + rect.h - section, h: section, dy: section * scale },
    ],
  };
}
