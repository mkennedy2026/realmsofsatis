/**
 * Path finding for enemies: a distance field flooded out from a target tile.
 * Every enemy chasing the same player shares one field.
 */
import type { CollisionMap } from './collision';
import type { Vec } from './math';

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;

export class Nav {
  private walkable!: Uint8Array;
  /** The state of the map's doors when `walkable` was worked out. */
  private version = -1;
  private readonly fields = new Map<number, Int32Array>();
  private readonly w: number;
  private readonly h: number;

  constructor(private readonly map: CollisionMap) {
    const d = map.dungeon;
    this.w = d.width;
    this.h = d.height;
    this.survey();
  }

  /** Looks at the map again if a door has opened or a chest has gone. */
  private survey(): void {
    const { map } = this;
    if (this.version === map.version) return;
    this.version = map.version;
    this.fields.clear();
    this.walkable = new Uint8Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!map.isOpen(x, y)) continue;
        const blocked = map.propsAt(x, y)?.some((c) => Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) < c.r + 0.18);
        this.walkable[y * this.w + x] = blocked ? 0 : 1;
      }
    }
    for (const tile of map.moving?.avoid ?? []) this.walkable[tile] = 0;
  }

  private open(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.walkable[y * this.w + x] === 1;
  }

  private field(target: number): Int32Array {
    let f = this.fields.get(target);
    if (f) return f;
    f = new Int32Array(this.w * this.h).fill(-1);
    const queue = new Int32Array(this.w * this.h);
    let head = 0;
    let tail = 0;
    f[target] = 0;
    queue[tail++] = target;
    while (head < tail) {
      const cell = queue[head++];
      const x = cell % this.w;
      const y = (cell - x) / this.w;
      for (const [dx, dy] of STEPS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.open(nx, ny)) continue;
        // No cutting across the corner of a wall.
        if (dx && dy && (!this.open(x + dx, y) || !this.open(x, y + dy))) continue;
        const n = ny * this.w + nx;
        if (f[n] !== -1) continue;
        f[n] = f[cell] + 1;
        queue[tail++] = n;
      }
    }
    if (this.fields.size > 24) this.fields.clear();
    this.fields.set(target, f);
    return f;
  }

  /** Says of any point how many tiles' walk it is from here, or -1 if there is no way. */
  steps(x: number, y: number): (x: number, y: number) => number {
    this.survey();
    const field = this.field(Math.floor(y) * this.w + Math.floor(x));
    return (px, py) => field[Math.floor(py) * this.w + Math.floor(px)];
  }

  /** Whether there is any way on foot from a to b, as the doors stand. */
  reachable(ax: number, ay: number, bx: number, by: number): boolean {
    const at = this.steps(bx, by);
    // Hard by a prop one may stand on a tile that is not walked through: the ones beside it will do.
    return at(ax, ay) >= 0 || STEPS.some(([dx, dy]) => this.open(Math.floor(ax) + dx, Math.floor(ay) + dy) && at(ax + dx, ay + dy) >= 0);
  }

  /** Can a body walk the straight line without meeting a wall or a prop? */
  clearPath(ax: number, ay: number, bx: number, by: number, radius: number): boolean {
    const length = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(length / 0.35);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (!this.map.isFree(ax + (bx - ax) * t, ay + (by - ay) * t, radius * 0.9)) return false;
    }
    return true;
  }

  /** The next point to walk towards on the way from a to b, or null if there is no way. */
  waypoint(ax: number, ay: number, bx: number, by: number): Vec | null {
    this.survey();
    const sx = Math.floor(ax);
    const sy = Math.floor(ay);
    const field = this.field(Math.floor(by) * this.w + Math.floor(bx));
    let best = this.open(sx, sy) ? field[sy * this.w + sx] : -1;
    if (best === -1) best = Infinity;
    let out: Vec | null = null;
    for (const [dx, dy] of STEPS) {
      const nx = sx + dx;
      const ny = sy + dy;
      if (!this.open(nx, ny)) continue;
      if (dx && dy && (!this.open(sx + dx, sy) || !this.open(sx, sy + dy))) continue;
      const v = field[ny * this.w + nx];
      if (v !== -1 && v < best) {
        best = v;
        out = { x: nx + 0.5, y: ny + 0.5 };
      }
    }
    return out;
  }
}
