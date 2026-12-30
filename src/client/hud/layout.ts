/** The map keeps its own setting; only the left stack scales with HUD size. */
export function hudCorners(width: number, height: number, u: number, size: number, leftUnitsTall: number) {
  const unit = Math.max(0.05 * u, Math.min(size * u, width / 350, (height - 67 * u) / leftUnitsTall));
  const left = 14 * unit;
  const barW = Math.min(230 * unit, width * 0.54 - left - 4 * unit);
  const leftEdge = left + barW + 4 * unit;
  const mapMaxWidth = Math.max(1, Math.min(width * 0.40 - 18 * u, width - leftEdge - 30 * u));
  return { unit, left, barW, leftEdge, mapMaxWidth };
}

export function bossBarLayout(width: number, height: number, u: number, touch: boolean, leftEdge: number, mapLeft: number, leftFoot: number, mapFoot: number) {
  const centered = width - 2 * Math.max(leftEdge, width - mapLeft) - 8 * u;
  const between = touch && centered >= 150 * u;
  const w = Math.min(520 * u, between ? centered : width * 0.72);
  const bottom = height - 40 * u;
  const below = Math.max(leftFoot, mapFoot) + 24 * u;
  const y = touch ? (between ? 30 * u : Math.min(below, bottom)) : bottom;
  return { x: (width - w) / 2, y, w, atTop: touch && y < bottom };
}
