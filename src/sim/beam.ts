/** Where the light from a lens goes, off one mirror and another, and whether it finds the eye. */

/** What the trace needs of a thing: enough of both ThingSpot and Thing. */
export interface Glass {
  kind: string;
  x: number;
  y: number;
  mark: number;
  on?: boolean;
}

export interface Beam {
  /** Where it starts, every mirror it turns at, and where it was last seen. */
  points: { x: number; y: number }[];
  /** Which way it was going at the end. */
  dir: { x: number; y: number };
  hit: boolean;
}

/** East, south, west, north: the lens's mark. */
const FACING = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** A mirror that is `on` lies as '\', and otherwise as '/'. */
export function trace(things: readonly Glass[]): Beam {
  const lens = things.find((t) => t.kind === 'lens');
  if (!lens) return { points: [], dir: { x: 1, y: 0 }, hit: false };
  let [dx, dy]: readonly number[] = FACING[lens.mark % 4];
  let at: { x: number; y: number } = lens;
  const points = [{ x: lens.x, y: lens.y }];
  const stops = things.filter((t) => t.kind === 'mirror' || t.kind === 'eye');
  for (let turn = 0; turn < 24; turn++) {
    let next: Glass | null = null;
    let near = Infinity;
    for (const t of stops) {
      const along = (t.x - at.x) * dx + (t.y - at.y) * dy;
      const off = Math.abs((t.x - at.x) * dy - (t.y - at.y) * dx);
      if (along > 0.1 && off < 0.1 && along < near) [next, near] = [t, along];
    }
    if (!next) break;
    at = next;
    points.push({ x: next.x, y: next.y });
    if (next.kind === 'eye') return { points, dir: { x: dx, y: dy }, hit: true };
    [dx, dy] = next.on ? [dy, dx] : [-dy || 0, -dx || 0];
  }
  return { points, dir: { x: dx, y: dy }, hit: false };
}
