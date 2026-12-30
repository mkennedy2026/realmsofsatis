/**
 * One room being furnished. Whatever is put down keeps clear of the ways between the
 * doors, of everything put down before it, and of the walls unless it belongs there.
 */
import type { Dice } from '../dice';
import type { EliteId } from '../data/hazards';
import { ENEMIES } from '../data/enemies';
import type { EnemyTypeId } from '../types';
import { SOLIDS, type DungeonBuilder } from './builder';
import type { Placed } from './layout';
import { type PropKind, Tile, isFloorTile } from './types';

interface Spot {
  x: number;
  y: number;
}
interface Taken extends Spot {
  r: number;
}

/** The narrowest gap left between two solid things, or between one and a way through. */
const GAP = 1;
/** Lit from no further than this, or the room gets another lamp. */
const DARK = 6.4;

export class Site {
  /** Tiles of floor, and those on the way from one door to another. */
  readonly tiles: Spot[] = [];
  private readonly ways = new Set<number>();
  /** Where not even litter may lie. */
  private readonly bare = new Set<number>();
  private readonly taken: Taken[] = [];
  private readonly lamps: Spot[] = [];
  /** The tile just inside each door. */
  readonly doors: Spot[];
  /** Where the ways through the room meet. */
  readonly hub: Spot;

  constructor(
    readonly b: DungeonBuilder,
    readonly dice: Dice,
    readonly room: Placed,
    readonly id: number,
    readonly puzzleHintsRequired = false,
  ) {
    for (let y = room.y0; y <= room.y1; y++) for (let x = room.x0; x <= room.x1; x++) if (this.floor(x, y)) this.tiles.push({ x, y });
    this.doors = room.doors.map(({ side, x0, y0, x1, y1 }) => {
      const [x, y] = [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2];
      return { x: x + (side === 'w' ? 1 : side === 'e' ? -1 : 0), y: y + (side === 'n' ? 1 : side === 's' ? -1 : 0) };
    });
    const [mx, my] = [(room.x0 + room.x1 + 1) / 2, (room.y0 + room.y1 + 1) / 2];
    this.hub = this.tiles.reduce((a, t) => (Math.hypot(t.x + 0.5 - mx, t.y + 0.5 - my) < Math.hypot(a.x + 0.5 - mx, a.y + 0.5 - my) ? t : a));
    this.clearWays();
  }

  private key = (x: number, y: number) => y * 4096 + x;

  floor(x: number, y: number): boolean {
    const { x0, y0, x1, y1 } = this.room;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1 && isFloorTile(this.b.tile(x, y));
  }

  /** Marks the shortest way from every door to the middle, as wide as someone walking it. */
  private clearWays(): void {
    const back = new Map<number, Spot | null>([[this.key(this.hub.x, this.hub.y), null]]);
    const queue = [this.hub];
    for (const at of queue) {
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const next = { x: at.x + dx, y: at.y + dy };
        const k = this.key(next.x, next.y);
        if (back.has(k) || !this.floor(next.x, next.y)) continue;
        back.set(k, at);
        queue.push(next);
      }
    }
    for (const door of this.doors) {
      let at: Spot | null | undefined = { x: Math.floor(door.x), y: Math.floor(door.y) };
      while (at) {
        this.ways.add(this.key(at.x, at.y));
        at = back.get(this.key(at.x, at.y));
      }
    }
  }

  /** Keeps a rectangle of tiles clear of everything that is not put there by hand. */
  reserve(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        this.ways.add(this.key(x, y));
        this.bare.add(this.key(x, y));
      }
    }
  }

  /** Says that something stands here which is not furniture. */
  claim(x: number, y: number, r: number): void {
    this.taken.push({ x, y, r });
  }

  /** Whether something of this girth could stand here, dry and out of the way. */
  free(x: number, y: number, r: number, gap = GAP): boolean {
    return this.dry(x, y) && this.fits([{ x, y, r }], gap);
  }

  /** Points on a square mesh about the middle of the room that something of this girth could stand at. */
  lattice(step: number, r: number, gap = 0.3, edge = 0.7): Spot[] {
    const [mx, my] = [this.hub.x + 0.5, this.hub.y + 0.5];
    const out: Spot[] = [];
    for (let j = -8; j <= 8; j++) {
      for (let i = -8; i <= 8; i++) {
        const [x, y] = [mx + i * step, my + j * step];
        if (this.room2(x, y, edge) >= edge && this.free(x, y, r, gap)) out.push({ x, y });
      }
    }
    return out;
  }

  /** Tries something out without keeping it, and says what it would have taken up. */
  trial<T>(fn: () => T): { out: T; claims: { x: number; y: number; r: number }[] } {
    const at = this.taken.length;
    const out = fn();
    return { out, claims: this.taken.splice(at) };
  }

  /** Several places to stand something of this girth, as far from one another as may be. */
  spread(count: number, r: number): Spot[] | null {
    const free = this.tiles.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 })).filter((p) => this.dry(p.x, p.y) && this.fits([{ ...p, r }], GAP));
    if (!free.length) return null;
    const out = [this.dice.pick(free)];
    while (out.length < count) {
      const alone = (p: Spot) => Math.min(...out.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
      const scored = free.map((p) => ({ p, gap: alone(p), score: alone(p) + this.dice.between(0, 3) }));
      const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
      if (best.gap < 3) return null;
      out.push(best.p);
    }
    for (const p of out) this.claim(p.x, p.y, r);
    return out;
  }

  /** Somewhere to stand a slab of stone with its back to a wall, and to stand before it. */
  slab(): Spot | null {
    return this.seek((tx, ty) => {
      if (this.floor(tx, ty - 1)) return null;
      const [x, y] = [tx + 0.5, ty + 0.55];
      if (!this.dry(x, y) || !this.dry(x, y + 1) || !this.fits([{ x, y, r: 0.34 }], 0.02) || !this.fits([{ x, y: y + 1, r: 0.3 }], 0.2, 0)) return null;
      this.claim(x, y, 0.34);
      this.claim(x, y + 1, 0.3);
      return { x, y };
    });
  }

  /** How far this point is from the nearest rock. */
  private room2(x: number, y: number, most: number): number {
    let best = most;
    for (let ty = Math.floor(y - most); ty <= Math.floor(y + most); ty++) {
      for (let tx = Math.floor(x - most); tx <= Math.floor(x + most); tx++) {
        if (this.floor(tx, ty)) continue;
        const dx = Math.max(tx - x, 0, x - tx - 1);
        const dy = Math.max(ty - y, 0, y - ty - 1);
        best = Math.min(best, Math.hypot(dx, dy));
      }
    }
    return best;
  }

  private onWay(x: number, y: number, r: number): boolean {
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
      for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
        if (this.ways.has(this.key(tx, ty)) && Math.hypot(tx + 0.5 - x, ty + 0.5 - y) < r) return true;
      }
    }
    return false;
  }

  /** Whether circles could stand here: `wall` is how far they must keep from rock. */
  private fits(circles: Taken[], wall: number, gap = GAP): boolean {
    return circles.every((c) => this.room2(c.x, c.y, c.r + wall + 0.01) >= c.r + wall && !this.onWay(c.x, c.y, c.r + 0.8) && this.taken.every((t) => Math.hypot(t.x - c.x, t.y - c.y) >= t.r + c.r + gap));
  }

  private circles(kind: PropKind, x: number, y: number): Taken[] {
    return SOLIDS[kind].map((s) => ({ x: x + s.dx, y: y + s.dy, r: s.r }));
  }

  /** Tries tiles in a random order until `test` accepts one. */
  private seek<T>(test: (x: number, y: number) => T | null, from = this.tiles): T | null {
    for (const t of this.dice.shuffled(from)) {
      const got = test(t.x, t.y);
      if (got) return got;
    }
    return null;
  }

  put(kind: PropKind, x: number, y: number, variant = 0): void {
    this.b.prop(kind, x, y, variant);
    this.taken.push(...this.circles(kind, x, y));
    if (kind === 'lantern' || kind === 'brazier' || kind === 'campfire') this.lamps.push({ x, y });
  }

  /** Stands something out on the floor, away from the walls. */
  stand(kind: PropKind, count = 1, variants = 1): void {
    for (let i = 0; i < count; i++) {
      this.seek((tx, ty) => {
        const [x, y] = [tx + this.dice.between(0.3, 0.7), ty + this.dice.between(0.3, 0.7)];
        if (!this.fits(this.circles(kind, x, y), GAP)) return null;
        this.put(kind, x, y, this.dice.whole(0, variants - 1));
        return true;
      });
    }
  }

  /** Stands something with its back to a north wall. */
  back(kind: PropKind, count = 1): void {
    for (let i = 0; i < count; i++) {
      this.seek((tx, ty) => {
        if (this.floor(tx, ty - 1)) return null;
        const [x, y] = [tx + 0.5, ty + 0.62];
        if (!this.fits(this.circles(kind, x, y), 0.05)) return null;
        this.put(kind, x, y);
        return true;
      });
    }
  }

  /** Barrels or crates, two to four of them, pushed into a corner. */
  stack(kind: 'barrel' | 'crate', count = 1): void {
    for (let i = 0; i < count; i++) {
      this.seek((tx, ty) => {
        const west = !this.floor(tx - 1, ty);
        const north = !this.floor(tx, ty - 1);
        if ((!west && this.floor(tx + 1, ty)) || (!north && this.floor(tx, ty + 1))) return null;
        const [ox, oy] = [west ? 1 : -1, north ? 1 : -1];
        const [x, y] = [tx + (west ? 0.62 : 0.38), ty + (north ? 0.66 : 0.4)];
        const step = kind === 'barrel' ? 0.8 : 0.94;
        const all = [[0, 0], [1, 0], [0, 1], [2, 0]].slice(0, this.dice.whole(2, 4)).map(([i, j]) => ({ x: x + ox * step * i, y: y + oy * step * 0.92 * j }));
        const solid = all.map((p) => this.circles(kind, p.x, p.y)[0]);
        if (!this.fits(solid, -0.12)) return null;
        for (const p of all) this.put(kind, p.x, p.y, this.dice.whole(0, 1));
        return true;
      });
    }
  }

  /** A table with a bench on either side. */
  table(count = 1): void {
    for (let i = 0; i < count; i++) {
      this.seek((tx, ty) => {
        const [x, y] = [tx + 0.5, ty + 0.5];
        const parts = [['table', 0], ['bench', -0.66], ['bench', 0.66]] as const;
        if (!this.fits(parts.flatMap(([kind, dy]) => this.circles(kind, x, y + dy)), GAP)) return null;
        for (const [kind, dy] of parts) this.put(kind, x, y + dy, kind === 'table' ? this.dice.whole(0, 1) : 0);
        return true;
      });
    }
  }

  /** A fire with bedding round it. */
  camp(): void {
    this.seek((tx, ty) => {
      const [x, y] = [tx + 0.5, ty + 0.5];
      if (!this.fits(this.circles('campfire', x, y), 2.2)) return null;
      this.put('campfire', x, y);
      const turn = this.dice.between(0, 6);
      for (let i = 0; i < 3; i++) this.b.prop('bedroll', x + Math.cos(turn + i * 2.1) * 2.1, y + Math.sin(turn + i * 2.1) * 1.6, i % 2);
      return true;
    });
  }

  /** Columns in rows, the same on both sides of the room, wherever nothing is in the way. */
  columns(kind: 'pillar' | 'mast', apart = 5.5): void {
    const { x0, y0, x1, y1 } = this.room;
    const [mx, my] = [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2];
    for (let x = mx - apart / 2 - apart * 4; x < x1; x += apart) {
      for (let y = my - (apart - 1) / 2 - (apart - 1) * 4; y < y1; y += apart - 1) {
        if (x > x0 && y > y0 && this.fits(this.circles(kind, x, y), GAP)) this.put(kind, x, y);
      }
    }
  }

  /** Things that lie flat, which anyone may walk over. */
  litter(kind: PropKind, count = 1, variants = 1): void {
    for (let i = 0; i < count; i++) {
      this.seek((tx, ty) => {
        const [x, y] = [tx + this.dice.between(0.3, 0.7), ty + this.dice.between(0.3, 0.7)];
        if (this.bare.has(this.key(tx, ty)) || this.room2(x, y, 0.8) < 0.7 || this.taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + 0.6)) return null;
        this.b.prop(kind, x, y, this.dice.whole(0, variants - 1));
        this.taken.push({ x, y, r: 0 });
        return true;
      });
    }
  }

  /** Pools of water. Size is roughly how many metres across. */
  pool(size: number, count = 1, at?: Spot): void {
    for (let i = 0; i < count; i++) {
      const mid = at ?? this.dice.pick(this.tiles);
      const [rx, ry] = [(size / 2) * this.dice.between(0.85, 1.25), (size / 2) * this.dice.between(0.75, 1.05)];
      const turn = this.dice.between(0, 6);
      for (const t of this.tiles) {
        const [dx, dy] = [(t.x - mid.x) / rx, (t.y - mid.y) / ry];
        const wobble = 1 + 0.16 * Math.sin(Math.atan2(dy, dx) * 3 + turn);
        if (Math.hypot(dx, dy) < wobble) this.b.wet(t.x, t.y);
      }
    }
  }

  private readonly dry = (x: number, y: number) => this.b.tile(Math.floor(x), Math.floor(y)) !== Tile.Water;

  private fromDoors(x: number, y: number): number {
    return Math.min(99, ...this.doors.map((d) => Math.hypot(d.x - x, d.y - y)));
  }

  /** A place for a chest: against a north wall if there is one free, dry, and as far from the doors as can be. */
  chest(): Spot | null {
    let best: (Spot & { score: number }) | null = null;
    for (const t of this.tiles) {
      const [x, y] = [t.x + 0.5, t.y + 0.7];
      if (!this.dry(x, y) || !this.dry(x, y + 1) || !this.fits([{ x, y, r: 0.42 }, { x, y: y + 1, r: 0.3 }], 0.2)) continue;
      const score = Math.min(this.fromDoors(x, y), 9) + (this.floor(t.x, t.y - 1) ? 0 : 5) + this.dice.between(0, 3);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (best) this.taken.push({ x: best.x, y: best.y, r: 0.42 }, { x: best.x, y: best.y + 1, r: 0.3 });
    return best;
  }

  /** Somewhere dry on open floor, for a sheet of paper. */
  page(nearDoor = false): Spot | null {
    const fit = (tx: number, ty: number): Spot | null => {
      const [x, y] = [tx + 0.5, ty + 0.5];
      if (nearDoor && this.bare.has(this.key(tx, ty))) return null;
      if (!this.dry(x, y) || this.room2(x, y, 1) < 0.5 || this.taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + (t.r === 0.42 ? 2.2 : 0.8))) return null;
      this.taken.push({ x, y, r: 0.2 });
      return { x, y };
    };
    if (!nearDoor) return this.seek(fit);
    const distance = (t: Spot) => this.fromDoors(t.x + 0.5, t.y + 0.5);
    for (const t of [...this.tiles].sort((a, b) => distance(a) - distance(b))) {
      const spot = fit(t.x, t.y);
      if (spot) return spot;
    }
    return null;
  }

  /** Torches along the north walls, hangings between them, and lamps where their light does not reach. */
  light(hanging: 'chains' | 'banner' | null, lamp: 'lantern' | 'brazier' = 'lantern', dim = false): void {
    const wall = (x: number, y: number) => !isFloorTile(this.b.tile(x, y)) && !isFloorTile(this.b.tile(x, y - 1)) && !isFloorTile(this.b.tile(x, y - 2));
    const faces = this.tiles.filter((t) => wall(t.x, t.y - 1));
    let hang = this.dice.chance(0.5);
    for (const t of faces) {
      const x = t.x + 0.5;
      if (this.lamps.some((l) => Math.hypot(l.x - x, l.y - t.y) < 5)) continue;
      const beside = faces.some((f) => f.y === t.y && f.x === t.x - 1) && faces.some((f) => f.y === t.y && f.x === t.x + 1);
      if (!beside) continue;
      // In an unlit room there is one torch left, by the first bit of wall.
      if (!dim || !this.lamps.length) this.b.torch(t.x, t.y - 1);
      this.lamps.push({ x, y: t.y });
      if (hanging && hang && faces.some((f) => f.y === t.y && f.x === t.x + 2)) this.b.hang(hanging, t.x + 2, t.y - 1);
      hang = !hang;
    }
    if (dim) return;
    for (let i = 0; i < 5; i++) {
      const dark = (t: Spot) => Math.min(99, ...this.lamps.map((l) => Math.hypot(l.x - t.x - 0.5, l.y - t.y - 0.5)));
      const darkest = this.tiles.reduce((a, t) => (dark(t) > dark(a) ? t : a));
      if (dark(darkest) < DARK) return;
      const near = this.tiles.filter((t) => Math.hypot(t.x - darkest.x, t.y - darkest.y) < 3.5);
      const done = this.seek((tx, ty) => {
        const [x, y] = [tx + 0.5, ty + 0.5];
        if (!this.fits(this.circles(lamp, x, y), 0.1, 0.9)) return null;
        this.put(lamp, x, y);
        return true;
      }, near);
      if (!done) this.lamps.push({ x: darkest.x, y: darkest.y }); // no room for one: leave it dark, and look elsewhere
    }
  }

  /** Puts whoever this den belongs to at the far end of it, side by side if there are two. */
  master(types: readonly EnemyTypeId[]): boolean {
    for (const type of types) {
      const { radius } = ENEMIES[type];
      let best: (Spot & { score: number }) | null = null;
      for (const t of this.tiles) {
        const [x, y] = [t.x + 0.5, t.y + 0.5];
        if (!this.dry(x, y) || this.room2(x, y, 1.6) < 1.5 || this.taken.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + radius + 0.5)) continue;
        const score = Math.min(this.fromDoors(x, y), 9) - Math.hypot(x - this.hub.x, y - this.hub.y) * 0.5 + this.dice.between(0, 1);
        if (!best || score > best.score) best = { x, y, score };
      }
      if (!best || this.fromDoors(best.x, best.y) < 4) return false;
      this.claim(best.x, best.y, radius);
      this.b.enemy(type, best.x, best.y, this.id, Math.PI / 2);
    }
    return true;
  }

  /** Finds a foe somewhere to stand that suits it. wave: see EnemySpawn. */
  foe(type: EnemyTypeId, wave = 0, elite?: EliteId): void {
    const swims = type === 'sailor' && this.tiles.some((t) => !this.dry(t.x, t.y));
    let best: (Spot & { score: number }) | null = null;
    for (let i = 0; i < 40; i++) {
      const t = this.dice.pick(this.tiles);
      const [x, y] = [t.x + 0.5, t.y + 0.5];
      if (this.room2(x, y, 0.9) < 0.5 || this.dry(x, y) === swims) continue;
      if (this.taken.some((o) => o.r > 0 && Math.hypot(o.x - x, o.y - y) < o.r + (o.r === 0.45 ? 1 : 0.55))) continue;
      const far = this.fromDoors(x, y);
      if (far < 3.5) continue;
      // Archers hang back and armour stands in the way. The rest are wherever they are.
      const score = this.dice.between(0, 4) + (type === 'crossbow' ? Math.min(far, 10) : type === 'armored' ? -Math.abs(far - 5.5) : Math.min(far, 6) * 0.5);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (!best) return;
    this.taken.push({ x: best.x, y: best.y, r: 0.45 });
    const door = this.doors.length ? this.dice.pick(this.doors) : this.hub;
    // Some of those who can walk about do.
    const wander = !wave && (type === 'skeleton' || type === 'bandit') && this.dice.chance(0.45) ? this.beat(best) : null;
    this.b.enemy(type, best.x, best.y, this.id, Math.atan2(door.y - best.y, door.x - best.x), { ...(wave ? { wave } : {}), ...(elite ? { elite } : {}), ...(wander ? { beat: wander } : {}) });
  }

  /** Two or three places to walk between, some way apart. */
  private beat(from: Spot): Spot[] | null {
    const out = [{ x: from.x, y: from.y }];
    for (let i = 0; i < 24 && out.length < 3; i++) {
      const t = this.dice.pick(this.tiles);
      const [x, y] = [t.x + 0.5, t.y + 0.5];
      if (this.room2(x, y, 0.9) < 0.5 || !this.dry(x, y) || this.taken.some((o) => o.r > 0 && Math.hypot(o.x - x, o.y - y) < o.r + 0.55)) continue;
      if (out.every((o) => Math.hypot(o.x - x, o.y - y) > 4.5)) out.push({ x, y });
    }
    return out.length > 1 ? out : null;
  }
}
