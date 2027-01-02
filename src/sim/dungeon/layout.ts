/**
 * Decides where rooms go and how they join up. Rooms are added one at a time, each
 * at the end of a passage from one already there, and then a few more passages are
 * dug so that there is more than one way round.
 *
 * Coordinates are tiles. North is up (smaller y). There are always at least three rows
 * of rock between floors that lie above one another, so that the tall north walls have
 * somewhere to stand.
 */
import type { Dice } from '../dice';
import { openings, outline, type Outline, type Shape, type Side } from './shapes';

/** What a room should be like. */
export interface Plan {
  w: [number, number];
  h: [number, number];
  shapes: readonly Shape[];
}

/** The end of a passage, seen from a room: the first line of tiles outside it. */
export interface Door {
  side: Side;
  passage: Passage;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Passage {
  a: Placed;
  b: Placed;
  /** Which way it runs. Those running north and south are four wide, the others three. */
  axis: 'x' | 'y';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Placed {
  /** Tile rectangle, inclusive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  outline: Outline;
  doors: Door[];
}

export interface Wanted {
  /** Rooms it may be joined to. */
  from: Placed[];
  sides: readonly Side[];
  /** A room to fight in, which is larger the more there are to fight. */
  roomy?: boolean;
  /** Tiles of passage, least and most. */
  length: [number, number];
  /** Width of the passage, if not the usual. */
  width?: number;
  /** Where the passage must come in, counted along the new room's own side. */
  at?: number | 'center';
  tries?: number;
}

const SIZE = 260;
/** How much longer each side of a fighting room is for every player after the first. */
const GROWTH = 0.105;
const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
const WIDTH = { x: 3, y: 4 } as const;
/** Rock left between any two floors that are not joined: columns, and rows. */
const APART = { x: 2, y: 3 } as const;

export class Layout {
  readonly rooms: Placed[] = [];
  readonly passages: Passage[] = [];
  private readonly used = new Uint8Array(SIZE * SIZE);
  /** Nothing is built south of this, where the wood is. */
  south = SIZE;

  private readonly grow: number;

  constructor(private readonly dice: Dice, party = 1) {
    this.grow = 1 + GROWTH * (Math.max(1, party) - 1);
  }

  private free(x0: number, y0: number, x1: number, y1: number): boolean {
    if (x0 < 0 || y0 < 0 || x1 >= SIZE || y1 >= SIZE) return false;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.used[y * SIZE + x]) return false;
    return true;
  }

  private take(r: { x0: number; y0: number; x1: number; y1: number }): void {
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) this.used[y * SIZE + x] = 1;
  }

  /** The first room, with its south-west corner about the middle of the bottom. */
  begin(o: Outline): Placed {
    const x0 = Math.floor((SIZE - o.w) / 2);
    const y0 = SIZE - 30;
    const room: Placed = { x0, y0, x1: x0 + o.w - 1, y1: y0 + o.h - 1, outline: o, doors: [] };
    this.rooms.push(room);
    this.take(room);
    this.south = y0 - 4;
    return room;
  }

  private join(a: Placed, b: Placed, passage: Passage, side: Side): void {
    this.passages.push(passage);
    this.take(passage);
    const { x0, y0, x1, y1 } = passage;
    const end = (s: Side) => (s === 'n' ? { x0, x1, y0: y1, y1 } : s === 's' ? { x0, x1, y0, y1: y0 } : s === 'e' ? { x0, x1: x0, y0, y1 } : { x0: x1, x1, y0, y1 });
    a.doors.push({ side, passage, ...end(side) });
    b.doors.push({ side: OPPOSITE[side], passage, ...end(OPPOSITE[side]) });
  }

  /** Nobody else's floor is too near a passage's flanks. */
  private clearPassage(p: { x0: number; y0: number; x1: number; y1: number }, axis: 'x' | 'y'): boolean {
    return axis === 'x' ? this.free(p.x0, p.y0 - APART.y, p.x1, p.y1 + APART.y) : this.free(p.x0 - APART.x, p.y0, p.x1 + APART.x, p.y1);
  }

  /** Adds a room at the end of a new passage, keeping the whole compact. Null if there was no space for it. */
  attach(plan: Plan, wanted: Wanted): Placed | null {
    const { dice } = this;
    let best: { score: number; room: Placed; a: Placed; side: Side; passage: Omit<Passage, 'a' | 'b'> } | null = null;
    const [mx, my] = this.middle();
    let found = 0;
    for (let t = 0; t < (wanted.tries ?? 160) && found < 14; t++) {
      const a = dice.pick(wanted.from);
      const side = dice.pick(wanted.sides);
      const axis = side === 'n' || side === 's' ? 'y' : 'x';
      const width = wanted.width ?? WIDTH[axis];
      const shape = dice.pick(plan.shapes);
      const [w, h] = [dice.whole(...plan.w), dice.whole(...plan.h)];
      const grow = wanted.roomy ? this.grow : 1;
      const o = outline(shape, Math.round(w * grow), Math.round(h * grow), dice);
      const outs = openings(a.outline, side, width);
      const ins = wanted.at === undefined ? openings(o, OPPOSITE[side], width)
        // A doorway given by count keeps its place from the middle when the room has grown.
        : [wanted.at === 'center' ? Math.floor(((axis === 'y' ? o.w : o.h) - width) / 2) : wanted.at + Math.floor((axis === 'y' ? o.w - w : o.h - h) / 2)];
      if (!outs.length || !ins.length) continue;
      const [out, into] = [dice.pick(outs), dice.pick(ins)];
      const long = dice.whole(...wanted.length);
      let passage: Omit<Passage, 'a' | 'b'>;
      let x0: number;
      let y0: number;
      if (axis === 'y') {
        const px = a.x0 + out;
        passage = side === 'n' ? { axis, x0: px, x1: px + width - 1, y0: a.y0 - long, y1: a.y0 - 1 } : { axis, x0: px, x1: px + width - 1, y0: a.y1 + 1, y1: a.y1 + long };
        x0 = px - into;
        y0 = side === 'n' ? passage.y0 - o.h : passage.y1 + 1;
      } else {
        const py = a.y0 + out;
        passage = side === 'e' ? { axis, y0: py, y1: py + width - 1, x0: a.x1 + 1, x1: a.x1 + long } : { axis, y0: py, y1: py + width - 1, x0: a.x0 - long, x1: a.x0 - 1 };
        y0 = py - into;
        x0 = side === 'e' ? passage.x1 + 1 : passage.x0 - o.w;
      }
      const room: Placed = { x0, y0, x1: x0 + o.w - 1, y1: y0 + o.h - 1, outline: o, doors: [] };
      if (room.y1 > this.south || !this.free(room.x0 - APART.x, room.y0 - APART.y, room.x1 + APART.x, room.y1 + APART.y) || !this.clearPassage(passage, axis)) continue;
      found++;
      // Near the middle of what is there, but not always as near as it could be.
      const score = Math.hypot((room.x0 + room.x1) / 2 - mx, (room.y0 + room.y1) / 2 - my) + a.doors.length * 5 + dice.between(0, 14);
      if (!best || score < best.score) best = { score, room, a, side, passage };
    }
    if (!best) return null;
    this.rooms.push(best.room);
    this.take(best.room);
    this.join(best.a, best.room, { ...best.passage, a: best.a, b: best.room }, best.side);
    return best.room;
  }

  /** Fills in every room and passage dug since the lists held only these. */
  undo(rooms: ReadonlySet<Placed>, passages: number): void {
    const gone = [...this.rooms.filter((r) => !rooms.has(r)), ...this.passages.slice(passages)];
    for (const r of gone) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) this.used[y * SIZE + x] = 0;
    const dug = new Set(this.passages.splice(passages));
    this.rooms.splice(0, this.rooms.length, ...this.rooms.filter((r) => rooms.has(r)));
    for (const r of this.rooms) r.doors = r.doors.filter((o) => !dug.has(o.passage));
  }

  private middle(): [number, number] {
    let [x, y] = [0, 0];
    for (const r of this.rooms) {
      x += (r.x0 + r.x1) / 2;
      y += (r.y0 + r.y1) / 2;
    }
    return [x / this.rooms.length, y / this.rooms.length];
  }

  /** How many passages lie between this room and every other. */
  distances(from: Placed): Map<Placed, number> {
    const out = new Map([[from, 0]]);
    for (const room of out.keys()) {
      for (const { passage } of room.doors) {
        const next = passage.a === room ? passage.b : passage.a;
        if (!out.has(next)) out.set(next, out.get(room)! + 1);
      }
    }
    return out;
  }

  /** Digs up to `count` more passages, between rooms that face each other but are a long way round. */
  shortcuts(rooms: Placed[], count: number): void {
    for (let dug = 0; dug < count; dug++) {
      const ways: { a: Placed; b: Placed; side: Side; passage: Omit<Passage, 'a' | 'b'>; round: number }[] = [];
      for (const a of rooms) {
        const far = this.distances(a);
        for (const b of rooms) {
          const round = far.get(b) ?? 0;
          if (a === b || round < 3) continue;
          for (const axis of ['x', 'y'] as const) {
            const gap = axis === 'x' ? b.x0 - a.x1 - 1 : a.y0 - b.y1 - 1;
            if (gap < 4 || gap > 13) continue;
            const side: Side = axis === 'x' ? 'e' : 'n';
            const from = axis === 'x' ? a.y0 : a.x0;
            const to = axis === 'x' ? b.y0 : b.x0;
            const theirs = new Set(openings(b.outline, OPPOSITE[side], WIDTH[axis]).map((k) => k + to));
            const both = openings(a.outline, side, WIDTH[axis]).map((k) => k + from).filter((k) => theirs.has(k));
            const fits = both.map((k) => (axis === 'x' ? { axis, y0: k, y1: k + WIDTH.x - 1, x0: a.x1 + 1, x1: b.x0 - 1 } : { axis, x0: k, x1: k + WIDTH.y - 1, y0: b.y1 + 1, y1: a.y0 - 1 })).filter((p) => this.clearPassage(p, axis));
            if (fits.length) ways.push({ a, b, side, passage: this.dice.pick(fits), round });
          }
        }
      }
      if (!ways.length) return;
      const way = this.dice.pick(ways);
      this.join(way.a, way.b, { ...way.passage, a: way.a, b: way.b }, way.side);
    }
  }

  /** Slides everything up into the corner of a map just large enough for it. */
  settle(margin: { left: number; top: number; right: number; bottom: number }): { width: number; height: number } {
    const left = Math.min(...this.rooms.map((r) => r.x0)) - margin.left;
    const top = Math.min(...this.rooms.map((r) => r.y0)) - margin.top;
    const doors = this.rooms.flatMap((r) => r.doors);
    for (const r of [...this.rooms, ...this.passages, ...doors]) {
      r.x0 -= left;
      r.x1 -= left;
      r.y0 -= top;
      r.y1 -= top;
    }
    return { width: Math.max(...this.rooms.map((r) => r.x1)) + margin.right + 1, height: Math.max(...this.rooms.map((r) => r.y1)) + margin.bottom + 1 };
  }
}
