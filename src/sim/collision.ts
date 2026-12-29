/** Circles against the tile grid and against the solid parts of props. */
import { clamp, dist } from './math';
import { type Dungeon, Tile, isFloor, tileAt } from './dungeon/types';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** Axis-aligned footprint with half extents, in metres. */
export interface Box {
  x: number; y: number; halfX: number; halfY: number;
  /** Preferred way out on a tie. A split box opens a lane along this axis. */
  escape: 'x' | 'y';
  gap?: number;
}

/** Signed distance from the faces, including the inner edges of a pair of jaws. */
export function boxContact(body: { x: number; y: number; radius: number }, box: Box) {
  const r = body.radius;
  let dx = body.x - box.x, dy = body.y - box.y;
  let sx = Math.abs(dx) - box.halfX, sy = Math.abs(dy) - box.halfY;
  if (sx > r + 1e-6 || sy > r + 1e-6) return;
  // A caught body leaves down the passage, never through the wall behind a ram.
  const inside = sx < 0 && sy < 0;
  if (inside && box.gap !== undefined && box.gap < r) {
    return box.escape === 'x' ? { depth: r - sx, nx: dx < 0 ? -1 : 1, ny: 0 }
      : { depth: r - sy, nx: 0, ny: dy < 0 ? -1 : 1 };
  }
  if (box.gap !== undefined && box.gap >= r) {
    if (box.escape === 'x' && (inside || box.gap - Math.abs(dy) > sy)) {
      sy = box.gap - Math.abs(dy);
      dy = -dy;
    } else if (box.escape === 'y' && (inside || box.gap - Math.abs(dx) > sx)) {
      sx = box.gap - Math.abs(dx);
      dx = -dx;
    }
  }
  const corner = sx > 0 && sy > 0;
  const d = corner ? Math.hypot(sx, sy) : Math.max(sx, sy);
  if (d > r + 1e-6) return;
  if (corner) return { depth: r - d, nx: Math.sign(dx) * sx / d, ny: Math.sign(dy) * sy / d };
  const alongX = sx === sy ? box.escape === 'x' : sx > sy;
  return { depth: r - d, nx: alongX ? (dx < 0 ? -1 : 1) : 0, ny: alongX ? 0 : (dy < 0 ? -1 : 1) };
}

/** Tall enough to stop a bolt. */
const TALL = new Set(['pillar', 'throne', 'mast', 'helm']);

export class CollisionMap {
  /** Prop circles, bucketed by every tile they touch. */
  private readonly buckets = new Map<number, Circle[]>();
  /** The ones tall enough to stop a bolt. */
  private readonly tall: Circle[] = [];
  /** Tiles shut off by a door or a cracked wall that still stands. */
  private closed = new Set<number>();
  /** What has been broken up and stands in the way no longer. */
  private readonly gone = new Set<Circle>();
  private readonly ofProp: Circle[][] = [];
  /** Solid things that may go away again: chests. */
  private loose: Circle[] = [];
  /** Goes up whenever the way through changes, so that path finding knows to look again. */
  version = 0;

  constructor(readonly dungeon: Dungeon, readonly moving?: { boxes: () => readonly Box[]; avoid: readonly number[] }) {
    for (const [i, prop] of dungeon.props.entries()) {
      this.ofProp[i] = [];
      for (const s of prop.solids) {
        const c = { x: prop.x + s.dx, y: prop.y + s.dy, r: s.r };
        this.ofProp[i].push(c);
        if (TALL.has(prop.kind)) this.tall.push(c);
        for (let ty = Math.floor(c.y - c.r); ty <= Math.floor(c.y + c.r); ty++) {
          for (let tx = Math.floor(c.x - c.r); tx <= Math.floor(c.x + c.r); tx++) {
            const key = ty * dungeon.width + tx;
            const list = this.buckets.get(key);
            if (list) list.push(c);
            else this.buckets.set(key, [c]);
          }
        }
      }
    }
  }

  setOpenings(closed: number[], loose: Circle[], smashed: readonly number[] = []): void {
    this.gone.clear();
    for (const i of smashed) for (const c of this.ofProp[i] ?? []) this.gone.add(c);
    this.closed = new Set(closed);
    this.loose = loose;
    this.version++;
  }

  /** Floor, and nothing shut across it. */
  isOpen(tx: number, ty: number): boolean {
    return isFloor(this.dungeon, tx, ty) && !this.closed.has(ty * this.dungeon.width + tx);
  }

  inWater(x: number, y: number): boolean {
    return tileAt(this.dungeon, Math.floor(x), Math.floor(y)) === Tile.Water;
  }

  propsAt(tx: number, ty: number): Circle[] | undefined {
    let fixed = this.buckets.get(ty * this.dungeon.width + tx);
    if (this.gone.size) fixed = fixed?.filter((c) => !this.gone.has(c));
    if (!this.loose.length) return fixed;
    const loose = this.loose.filter((c) => c.x + c.r >= tx && c.x - c.r <= tx + 1 && c.y + c.r >= ty && c.y - c.r <= ty + 1);
    return loose.length ? [...(fixed ?? []), ...loose] : fixed;
  }

  /** Whether nothing solid stands on any part of a tile. */
  vacant(tx: number, ty: number): boolean {
    return !(this.propsAt(tx, ty) ?? []).some((c) => dist(c.x, c.y, clamp(c.x, tx, tx + 1), clamp(c.y, ty, ty + 1)) < c.r - 0.02);
  }

  /** True if a body of this radius can stand here. */
  isFree(x: number, y: number, radius: number): boolean {
    const probe = { x, y, radius };
    this.pushOut(probe);
    return Math.abs(probe.x - x) < 1e-6 && Math.abs(probe.y - y) < 1e-6;
  }

  /** Moves a body, sliding along whatever it meets. Never tunnels through walls. */
  move(body: { x: number; y: number; radius: number }, dx: number, dy: number): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (body.radius * 0.5)));
    for (let i = 0; i < steps; i++) {
      body.x += dx / steps;
      body.y += dy / steps;
      this.pushOut(body);
    }
  }

  pushOut(body: { x: number; y: number; radius: number }): void {
    this.separateFrom(body, true);
    // A body wedged between furniture and a wall gives way on the furniture, never the wall.
    this.separateFrom(body, false);
  }

  private separateFrom(body: { x: number; y: number; radius: number }, furniture: boolean): void {
    const r = body.radius;
    // Deepest overlap first, so a body sliding along a wall does not snag on tile seams.
    for (let pass = 0; pass < 4; pass++) {
      let depth = 1e-7;
      let nx = 0;
      let ny = 0;
      // Temporary obstacles move under stationary bodies too. Keep them out of the static nav survey.
      if (furniture && this.moving) for (const box of this.moving.boxes()) {
        const hit = boxContact(body, box);
        if (hit && hit.depth > depth) ({ depth, nx, ny } = hit);
      }
      const x0 = Math.floor(body.x - r);
      const x1 = Math.floor(body.x + r);
      const y0 = Math.floor(body.y - r);
      const y1 = Math.floor(body.y + r);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!this.isOpen(tx, ty)) {
            const cx = clamp(body.x, tx, tx + 1);
            const cy = clamp(body.y, ty, ty + 1);
            const dx = body.x - cx;
            const dy = body.y - cy;
            const d = Math.hypot(dx, dy);
            if (d > 1e-9) {
              if (r - d > depth) {
                depth = r - d;
                nx = dx / d;
                ny = dy / d;
              }
            } else {
              // Centre is inside the tile: leave through the nearest side that opens onto floor.
              const exits = [
                { d: body.x - tx, x: -1, y: 0, ok: this.isOpen(tx - 1, ty) },
                { d: tx + 1 - body.x, x: 1, y: 0, ok: this.isOpen(tx + 1, ty) },
                { d: body.y - ty, x: 0, y: -1, ok: this.isOpen(tx, ty - 1) },
                { d: ty + 1 - body.y, x: 0, y: 1, ok: this.isOpen(tx, ty + 1) },
              ];
              for (const e of exits) {
                if (e.ok && e.d + r > depth) {
                  depth = e.d + r;
                  nx = e.x;
                  ny = e.y;
                  break;
                }
              }
            }
          }
          const props = furniture ? this.propsAt(tx, ty) : undefined;
          if (!props) continue;
          for (const c of props) {
            const dx = body.x - c.x;
            const dy = body.y - c.y;
            const d = Math.hypot(dx, dy);
            const overlap = r + c.r - d;
            if (overlap > depth) {
              depth = overlap;
              nx = d > 1e-9 ? dx / d : 1;
              ny = d > 1e-9 ? dy / d : 0;
            }
          }
        }
      }
      if (depth <= 1e-7) return;
      body.x += nx * depth;
      body.y += ny * depth;
    }
  }

  /** Whether something flying at chest height gets from a to b: walls and pillars stop it, tables do not. */
  clearShot(ax: number, ay: number, bx: number, by: number, girth = 0.05): boolean {
    if (!this.lineOfSight(ax, ay, bx, by)) return false;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    for (const c of this.tall) {
      const t = clamp(((c.x - ax) * dx + (c.y - ay) * dy) / len2, 0, 1);
      if (Math.hypot(ax + dx * t - c.x, ay + dy * t - c.y) < c.r + girth) return false;
    }
    return true;
  }

  /** Walls block sight (and sword blows). Props do not. */
  lineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    let tx = Math.floor(ax);
    let ty = Math.floor(ay);
    const ex = Math.floor(bx);
    const ey = Math.floor(by);
    const dx = bx - ax;
    const dy = by - ay;
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const ddx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const ddy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    let mx = dx !== 0 ? (dx > 0 ? tx + 1 - ax : ax - tx) * ddx : Infinity;
    let my = dy !== 0 ? (dy > 0 ? ty + 1 - ay : ay - ty) * ddy : Infinity;
    for (let guard = 0; guard < 256; guard++) {
      if (!this.isOpen(tx, ty)) return false;
      if (tx === ex && ty === ey) return true;
      // Both ends can lie on the very edge of a tile, where there is nothing left to cross.
      if (Math.min(mx, my) >= 1) return this.isOpen(ex, ey);
      if (mx < my) {
        mx += ddx;
        tx += sx;
      } else {
        my += ddy;
        ty += sy;
      }
    }
    return false;
  }
}
