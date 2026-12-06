/** Keep a Phobos wall's scale and ground anchor while removing its three middle courses. */
export function phobosReducedWallGeometry(rect, scale = 1) {
  if (!rect || !Number.isFinite(rect.h) || rect.h <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
  const section = rect.h * 0.2;
  return {
    yOffset: rect.h * 0.6 * scale,
    height: rect.h * 0.4 * scale,
    sections: [
      { sy: rect.sy, h: section, dy: 0 },
      { sy: rect.sy + rect.h - section, h: section, dy: section * scale },
    ],
  };
}
