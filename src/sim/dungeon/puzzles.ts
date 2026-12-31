/**
 * The puzzle rooms. Each is furnished three times over, once for each difficulty, so that the
 * same dungeon asks more of a Lord than of a Squire without the map itself changing.
 */
import type { Dice } from '../dice';
import { pushPath, type Square } from '../push';
import type { DungeonBuilder } from './builder';
import { trace } from '../beam';
import type { SpecialKind } from './special';
import type { Site } from './site';
import { Tile, type PuzzleKind, type PuzzleWay, type ThingKind, type ThingSpot } from './types';

interface Spot {
  x: number;
  y: number;
}
type Ways = [PuzzleWay, PuzzleWay, PuzzleWay];
type Level = 0 | 1 | 2;

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const round = (n: number) => Math.round(n * 10) / 10;

/** Length of the shortest walk that takes them all in. */
export function tour(spots: readonly Spot[]): number {
  const go = (at: Spot | null, left: readonly Spot[]): number => (left.length ? Math.min(...left.map((next, i) => (at ? gap(at, next) : 0) + go(next, left.filter((_, j) => j !== i)))) : 0);
  return go(null, spots);
}

/** The stones that hold: up from the south edge a row or two at a time, and some way along between. */
export function pathAcross(dice: Dice, x0: number, y0: number, x1: number, y1: number, turn = 0.72): Spot[] {
  let x = dice.whole(x0 + 1, x1 - 1);
  const out: Spot[] = [];
  for (let y = y1; y >= y0; y--) {
    out.push({ x, y });
    if (y === y0 || !dice.chance(turn)) continue;
    let to = dice.whole(x0, x1);
    if (Math.abs(to - x) < 2) to = x > (x0 + x1) / 2 ? dice.whole(x0, x - 2) : dice.whole(x + 2, x1);
    while (x !== to) out.push({ x: (x += Math.sign(to - x)), y });
  }
  return out;
}

const at = (kind: ThingKind, p: Spot, roomId: number, mark = 0, on = false): ThingSpot => ({ kind, x: p.x, y: p.y, roomId, mark, ...(on ? { on } : {}) });

/**
 * Tries each difficulty's furnishing by itself, and then keeps all of them clear of whatever
 * is put down afterwards. Null if any of the three would not fit.
 */
function ways(s: Site, make: (level: Level) => PuzzleWay | null, reservedHint?: Spot): Ways | null {
  const out: PuzzleWay[] = [];
  const claims: { x: number; y: number; r: number }[] = [];
  for (const level of [0, 1, 2] as const) {
    const tried = s.trial(() => {
      const way = make(level);
      if (!way) return null;
      // Keep it off each difficulty's puzzle pieces and out of reserved hazard areas.
      const page = reservedHint ?? s.page(true);
      if (!page) return null;
      way.things.push(at('scrap', page, s.id, s.dice.whole(0, 1)));
      return way;
    });
    if (!tried.out) return null;
    out.push(tried.out);
    claims.push(...tried.claims);
  }
  for (const c of claims) s.claim(c.x, c.y, c.r);
  return out as Ways;
}

function chest(s: Site, b: DungeonBuilder, use: Parameters<SpecialKind['set']>[3]): Spot | null {
  const spot = s.chest();
  if (spot) b.chest(spot.x, spot.y, s.id, use);
  return spot;
}

const hub = (s: Site): Spot => ({ x: s.hub.x + 0.5, y: s.hub.y + 0.5 });

/** `count` of the mesh points, none nearer another than `apart`. */
function scatter(s: Site, dice: Dice, count: number, step: number, r: number, apart = 0): Spot[] | null {
  const out: Spot[] = [];
  for (const p of dice.shuffled(s.lattice(step, r))) {
    if (out.length === count) break;
    if (out.every((o) => gap(o, p) >= apart)) out.push(p);
  }
  if (out.length < count) return null;
  for (const p of out) s.claim(p.x, p.y, r);
  return out;
}

/* ---------------------------------------------------------------- lamps and fire */

function lamps(s: Site): Ways | null {
  const PACE = [3, 3.2, 3.2];
  const BLOW = 0.35;
  const SPARE = [2.6, 1.4, 0.9];
  return ways(s, (i) => {
    const count = 3 + i;
    const found = s.spread(count, 0.34);
    if (!found) return null;
    return { things: found.map((l, k) => at('lamp', l, s.id, k)), params: { seconds: round(tour(found) / PACE[i] + BLOW * (count - 1) + SPARE[i]) } };
  });
}

/** The fewest strikes that light every lamp, when striking one turns it and those chalked to it. */
export function strikesNeeded(links: readonly number[][]): number {
  const n = links.length;
  const turns = links.map((others, i) => others.reduce((m, j) => m | (1 << j), 1 << i));
  let best = Infinity;
  for (let pick = 0; pick < 1 << n; pick++) {
    let lit = 0;
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (!(pick & (1 << i))) continue;
      lit ^= turns[i];
      count++;
    }
    if (lit === (1 << n) - 1) best = Math.min(best, count);
  }
  return best;
}

function crossed(s: Site, dice: Dice): Ways | null {
  return ways(s, (i) => {
    const count = 4 + i;
    const found = scatter(s, dice, count, 2.6, 0.34);
    if (!found) return null;
    for (let tries = 0; tries < 300; tries++) {
      const links: number[][] = found.map(() => []);
      // Chalk runs from a lamp to one of its nearer neighbours, which keeps the lines readable.
      for (let k = 0; k < count - 1 + i; k++) {
        const a = dice.whole(0, count - 1);
        const near = found.map((_, j) => j).filter((j) => j !== a && !links[a].includes(j)).sort((x, y) => gap(found[a], found[x]) - gap(found[a], found[y])).slice(0, 2);
        if (!near.length) continue;
        const to = dice.pick(near);
        links[a].push(to);
        links[to].push(a);
      }
      if (strikesNeeded(links) !== 2 + i || links.some((l) => !l.length)) continue;
      return { things: found.map((l, k) => at('lamp', l, s.id, k)), params: { links } };
    }
    return null;
  });
}

function ember(s: Site): Ways | null {
  return ways(s, (i) => {
    const count = 2 + i;
    const found = s.spread(count + 1, 0.34);
    if (!found) return null;
    const [fire, ...rest] = found;
    const far = Math.max(...rest.map((l) => gap(fire, l)));
    const seconds = round(Math.max([9, 7, 6][i], far / 3 + [3.2, 2.4, 1.8][i]));
    return { things: [at('hearth', fire, s.id), ...rest.map((l, k) => at('lamp', l, s.id, k))], params: { seconds } };
  });
}

/* ---------------------------------------------------------------- weights */

/** Where a block starts so that it can be got to its plate: pulled back from there, a stretch at a time, with room behind it for whoever pushes. */
function pullBack(from: Spot, dice: Dice, free: (x: number, y: number) => boolean): Spot | null {
  let { x, y } = from;
  let across = dice.chance(0.5);
  for (let leg = 0; leg < 3; leg++, across = !across) {
    const by = dice.chance(0.5) ? 1 : -1;
    const [dx, dy] = across ? [by, 0] : [0, by];
    const long = dice.whole(2, 4);
    for (let i = 0; i < long && free(x + dx, y + dy) && free(x + 2 * dx, y + 2 * dy); i++) [x, y] = [x + dx, y + dy];
  }
  return Math.abs(x - from.x) + Math.abs(y - from.y) >= 3 && x !== from.x && y !== from.y ? { x, y } : null;
}

/** Plates, and blocks that can each in turn be got to one. With signs, every plate wants the block that bears its own. */
function weights(s: Site, dice: Dice, use: Parameters<SpecialKind['set']>[3], b: DungeonBuilder, signs: boolean): Ways | null {
  const { x0, y0, x1, y1 } = s.room;
  const box = chest(s, b, use);
  if (!box) return null;
  const solid = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  // Nothing is left in a doorway, or in front of the chest.
  for (const d of s.doors) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) solid.add(key(Math.floor(d.x) + dx, Math.floor(d.y) + dy));
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) solid.add(key(Math.floor(box.x) + dx, Math.floor(box.y) + dy));
  const inner = (x: number, y: number, edge: number) => x >= x0 + edge && x <= x1 - edge && y >= y0 + edge && y <= y1 - edge && !solid.has(key(x, y));
  const spot = (edge: number): Spot => ({ x: dice.whole(x0 + edge, x1 - edge), y: dice.whole(y0 + edge, y1 - edge) });
  const pillars: Spot[] = [];
  for (let i = 0; i < 60 && pillars.length < 3; i++) {
    const p = spot(3);
    if (!inner(p.x, p.y, 3) || pillars.some((o) => gap(o, p) < 4)) continue;
    pillars.push(p);
  }
  for (const p of pillars) {
    solid.add(key(p.x, p.y));
    s.put('pillar', p.x + 0.5, p.y + 0.5);
  }
  const door: Square = s.doors.length ? { x: Math.floor(s.doors[0].x), y: Math.floor(s.doors[0].y) } : { x: s.hub.x, y: s.hub.y };
  const stone = new Set([...pillars.map((p) => key(p.x, p.y)), key(Math.floor(box.x), Math.floor(box.y))]);
  const walkable = (t: Square) => t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1 && s.floor(t.x, t.y) && !stone.has(key(t.x, t.y));

  return ways(s, (level) => {
    const count = 2 + level;
    const moved = signs ? count : count - 1;
    for (let tries = 0; tries < 400; tries++) {
      const plates: Spot[] = [];
      for (let i = 0; i < 40 && plates.length < count; i++) {
        const p = spot(2);
        if (inner(p.x, p.y, 2) && plates.every((o) => gap(o, p) >= (count > 3 ? 3 : 4))) plates.push(p);
      }
      if (plates.length < count) continue;
      // Each is worked back from its plate, last first: the earlier ones are home by then, and the later ones not yet moved.
      const starts: Spot[] = [];
      for (let k = moved - 1; k >= 0; k--) {
        const free = (x: number, y: number) => inner(x, y, 0) && !plates.slice(0, k).some((o) => o.x === x && o.y === y) && !starts.slice(k + 1).some((o) => o && o.x === x && o.y === y);
        const from = pullBack(plates[k], dice, free);
        if (!from) break;
        starts[k] = from;
      }
      if (starts.filter(Boolean).length < moved) continue;
      if (starts.some((o, k) => !inner(o.x, o.y, 1) || plates.some((p) => gap(p, o) < 1.5) || starts.some((q, j) => j !== k && gap(q, o) < 2))) continue;
      // And proved: every block can be got home, one after another, from the door.
      let who: Square = door;
      let ok = true;
      for (let k = 0; k < moved && ok; k++) {
        const others = [...plates.slice(0, k), ...starts.slice(k + 1)];
        const clear = (t: Square) => walkable(t) && !others.some((o) => o.x === t.x && o.y === t.y);
        const pushes = pushPath(clear, starts[k], plates[k], who);
        // Whoever pushed it home is left standing where it was a moment before.
        if (pushes?.length) who = { x: (pushes.at(-1)!.from.x + pushes.at(-1)!.to.x) / 2, y: (pushes.at(-1)!.from.y + pushes.at(-1)!.to.y) / 2 };
        else ok = false;
      }
      if (!ok) continue;
      const marks = signs ? dice.shuffled(Array.from({ length: SIGN_COUNT }, (_, n) => n)).slice(0, count) : plates.map((_, k) => k);
      const mid = (p: Spot) => ({ x: p.x + 0.5, y: p.y + 0.5 });
      for (const p of [...plates, ...starts]) s.claim(p.x + 0.5, p.y + 0.5, 0.6);
      return { things: [...plates.map((p, k) => at('plate', mid(p), s.id, marks[k])), ...starts.map((p, k) => at('block', mid(p), s.id, marks[k]))], params: {} };
    }
    return null;
  });

}

/** How many different marks there are to cut into stone. */
export const SIGN_COUNT = 12;

/* ---------------------------------------------------------------- bells */

function bells(s: Site, dice: Dice): Ways | null {
  return ways(s, (i) => {
    const count = 3 + i;
    const found = s.spread(count, 0.3);
    if (!found) return null;
    return { things: found.map((l, k) => at('bell', l, s.id, k)), params: { order: dice.shuffled(found.map((_, k) => k)) } };
  });
}

function echo(s: Site, dice: Dice): Ways | null {
  const runes = [3, 5, 6];
  return ways(s, (i) => {
    const count = i === 2 ? 5 : 4;
    const found = s.spread(count, 0.3);
    if (!found) return null;
    const tune: number[] = [];
    while (tune.length < runes[i]) {
      const next = dice.whole(0, count - 1);
      if (tune.at(-1) !== next || tune.at(-2) !== next) tune.push(next);
    }
    // On Lord, repeating each prefix can mean twenty bell strikes across the room.
    return { things: found.map((l, k) => at('bell', l, s.id, k)), params: { order: tune, ...(i === 2 ? { seconds: 120 } : {}) } };
  });
}

function count(s: Site, dice: Dice): Ways | null {
  const mid = hub(s);
  s.claim(mid.x, mid.y, 0.3);
  return ways(s, (i) => {
    const lit = dice.whole([3, 5, 8][i], [5, 8, 12][i]);
    const dark = [1, 3, 4][i];
    const found = scatter(s, dice, lit + dark, 1.7, 0.2, 1.5);
    if (!found) return null;
    return { things: [at('bell', mid, s.id), ...found.map((p, k) => at('candle', p, s.id, k, k < lit))], params: { order: [lit] } };
  });
}

/* ---------------------------------------------------------------- floors */

function floorGrid(s: Site, b: DungeonBuilder, use: Parameters<SpecialKind['set']>[3]) {
  const { x0, y0, x1, y1 } = s.room;
  const mid = Math.floor((x0 + x1) / 2);
  const grid = { x0, y0: y0 + 4, x1, y1: y1 - 4 };
  s.reserve(x0, grid.y0 - 1, x1, grid.y1 + 1);
  s.claim(mid + 0.5, y0 + 0.7, 0.42);
  s.claim(mid + 0.5, y0 + 1.7, 0.3);
  s.claim(mid + 2.5, y0 + 1.9, 0.5);
  b.chest(mid + 0.5, y0 + 0.7, s.id, use);
  return { grid, side: { x: mid + 2.5, y: y0 + 1.9 } };
}

/** A random walk over every square of a mesh, cut off after `count` of them: a way of treading each once always exists. */
function walkOf(dice: Dice, side: number, count: number): Spot[] {
  const seen = new Set<number>();
  const path: Spot[] = [];
  const go = (x: number, y: number): boolean => {
    path.push({ x, y });
    seen.add(y * side + x);
    if (path.length === count) return true;
    for (const [dx, dy] of dice.shuffled([[1, 0], [-1, 0], [0, 1], [0, -1]])) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx >= 0 && ny >= 0 && nx < side && ny < side && !seen.has(ny * side + nx) && go(nx, ny)) return true;
    }
    path.pop();
    seen.delete(y * side + x);
    return false;
  };
  for (let tries = 0; tries < 30; tries++) if (go(dice.whole(0, side - 1), dice.whole(0, side - 1))) break;
  return path;
}

/** Metres between one flag of the penance floor and the next. */
export const STRIDE = 1.5;

function steps(s: Site, dice: Dice): Ways | null {
  const mid = hub(s);
  const out = ways(s, (i) => {
    const side = 3 + i;
    const cells = walkOf(dice, side, [9, 14, 21][i]);
    const places = cells.map((c) => ({ x: mid.x + (c.x - (side - 1) / 2) * STRIDE, y: mid.y + (c.y - (side - 1) / 2) * STRIDE, mark: c.y * 8 + c.x }));
    if (places.some((p) => !s.floor(Math.floor(p.x), Math.floor(p.y)))) return null;
    for (const p of places) s.claim(p.x, p.y, 0.45);
    return { things: places.map((p) => at('flag', p, s.id, p.mark)), params: {} };
  });
  return out;
}

/* ---------------------------------------------------------------- lights */

function wisp(s: Site, dice: Dice): Ways | null {
  // The light travels all round this room. Pick an entrance alcove first so its route avoids the page.
  const hint = s.page(true);
  if (!hint) return null;
  return ways(s, (i) => {
    const path = scatter(s, dice, 6, 2.6, 0.3, 3);
    if (!path) return null;
    return { things: [at('wisp', path[0], s.id)], params: { path, seconds: [6, 7, 8][i], reach: [1.5, 1.25, 1.05][i], pace: [1.7, 2.3, 2.9][i] } };
  }, hint);
}

const EAST = 0;

function beam(s: Site, dice: Dice): Ways | null {
  return ways(s, (i) => {
    const mesh = s.lattice(3, 0.35, 0.2, 1);
    const xs = [...new Set(mesh.map((p) => p.x))].sort((a, b) => a - b);
    const ys = [...new Set(mesh.map((p) => p.y))].sort((a, b) => a - b);
    const has = new Set(mesh.map((p) => `${xs.indexOf(p.x)},${ys.indexOf(p.y)}`));
    return buildBeam(s, dice, xs, ys, has, 2 + i, i);
  });
}

/** A path from the lens to the eye with exactly `turns` corners, a mirror at each, and then the mirrors knocked about. */
function buildBeam(s: Site, dice: Dice, xs: number[], ys: number[], has: Set<string>, turns: number, decoys: number): PuzzleWay | null {
  for (let tries = 0; tries < 600; tries++) {
    let cx = 0;
    let cy = dice.whole(0, ys.length - 1);
    if (!has.has(`${cx},${cy}`)) continue;
    const used = new Set([`${cx},${cy}`]);
    const lens = { x: xs[cx], y: ys[cy] };
    const mirrors: { x: number; y: number; on: boolean }[] = [];
    let dir = { x: 1, y: 0 };
    let eye: Spot | null = null;
    let fine = true;
    for (let leg = 0; leg <= turns && fine; leg++) {
      if (leg > 0) {
        const across = dir.y === 0 ? { x: 0, y: 1 } : { x: 1, y: 0 };
        const next = dice.chance(0.5) ? across : { x: -across.x, y: -across.y };
        // A '\' turns east to south; a '/' turns east to north.
        mirrors.push({ x: xs[cx], y: ys[cy], on: next.x === dir.y && next.y === dir.x });
        dir = next;
      }
      const most = dir.x > 0 ? xs.length - 1 - cx : dir.x < 0 ? cx : dir.y > 0 ? ys.length - 1 - cy : cy;
      if (most < 1) {
        fine = false;
        break;
      }
      for (let n = dice.whole(1, most); n > 0; n--) {
        cx += dir.x;
        cy += dir.y;
        const k = `${cx},${cy}`;
        if (!has.has(k) || used.has(k)) {
          fine = false;
          break;
        }
        used.add(k);
      }
    }
    if (!fine) continue;
    eye = { x: xs[cx], y: ys[cy] };
    const spare = dice.shuffled([...has].filter((k) => !used.has(k))).slice(0, decoys);
    for (const k of spare) {
      const [i, j] = k.split(',').map(Number);
      mirrors.push({ x: xs[i], y: ys[j], on: dice.chance(0.5) });
    }
    // Knocked about until the light goes somewhere else.
    for (let k = 0; k < 20; k++) {
      const set = mirrors.map((m) => ({ ...m, on: dice.chance(0.5) }));
      const things = [at('lens', lens, s.id, EAST), at('eye', eye, s.id), ...set.map((m, n) => at('mirror', m, s.id, n, m.on))];
      if (trace(things).hit) continue;
      for (const p of [lens, eye, ...mirrors]) s.claim(p.x, p.y, 0.35);
      return { things, params: {} };
    }
  }
  return null;
}

/* ---------------------------------------------------------------- finding */

function impostor(s: Site, dice: Dice): Ways | null {
  return ways(s, (i) => {
    const found = scatter(s, dice, 4 + 2 * i, 2.2, 0.4, 2.2);
    if (!found) return null;
    const which = dice.whole(0, found.length - 1);
    return { things: found.map((p, k) => at('statue', p, s.id, k)), params: { order: [which] } };
  });
}

function pairs(s: Site, dice: Dice): Ways | null {
  return ways(s, (i) => {
    const many = [3, 4, 6][i];
    const found = scatter(s, dice, many * 2, 1.9, 0.45, 1.8);
    if (!found) return null;
    const marks = dice.shuffled(Array.from({ length: SIGN_COUNT }, (_, n) => n)).slice(0, many);
    const faces = dice.shuffled([...marks, ...marks]);
    return { things: found.map((p, k) => at('slab', p, s.id, faces[k])), params: {} };
  });
}

/** The box stands here; the skulls are strewn about other rooms by whoever plans the dungeon. */
function skulls(s: Site): Ways | null {
  const mid = hub(s);
  s.claim(mid.x, mid.y, 0.62);
  return ways(s, (i) => ({ things: [at('ossuary', mid, s.id)], params: { order: [[2, 3, 3][i]] } }));
}

/* ---------------------------------------------------------------- the rooms */

type Setter = SpecialKind['set'];
const made = (kind: PuzzleKind, fit: (s: Site, b: DungeonBuilder, dice: Dice, use: Parameters<Setter>[3]) => Ways | null, more?: (s: Site) => void): Setter => (s, b, dice, use) => {
  if (!chest(s, b, use)) return false;
  const out = fit(s, b, dice, use);
  if (!out) return false;
  const { x, y } = hub(s);
  b.puzzle(kind, s.id, x, y, { ways: out });
  more?.(s);
  return true;
};

const dress = {
  pillars: (s: Site) => {
    s.columns('pillar', 6.5);
    s.litter('rubble', 2, 2);
    s.litter('bones', 1, 2);
  },
  hold: (s: Site) => {
    s.litter('ropecoil', 2);
    s.stack('barrel', 1);
    s.stack('crate', 1);
    s.litter('bones', 1, 2);
  },
  bones: (s: Site) => {
    s.litter('bones', 4, 2);
    s.litter('rubble', 1, 2);
  },
  none: () => {},
};

/** An eight-turn route with side branches that look promising but cannot shortcut it. */
const GALLERY_ROUTE = [[0, 1], [2, 1], [2, 4], [4, 4], [4, 0], [6, 0], [6, 3], [5, 3], [5, 4], [6, 4]] as const;
const GALLERY_DECOYS = [[0, 0], [0, 2], [0, 4], [1, 2], [5, 1]] as const;

export const LENS_GALLERY: SpecialKind = {
  name: 'The Lens Gallery', role: 'puzzle', w: [17, 19], h: [13, 15], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner',
  set: (s, b, dice, use) => {
    const mid = hub(s);
    const sx = dice.chance(0.5) ? 1 : -1;
    const sy = dice.chance(0.5) ? 1 : -1;
    const dx = dice.between(2.25, 2.45) * sx;
    const dy = dice.between(2.25, 2.45) * sy;
    const stand = ([x, y]: readonly [number, number]): Spot => ({ x: mid.x + (x - 3) * dx, y: mid.y + (y - 2) * dy });
    const route = GALLERY_ROUTE.map(stand);
    const lens = at('lens', route[0], s.id, sx > 0 ? EAST : 2);
    const eye = at('eye', route[route.length - 1], s.id);
    const mirrors = route.slice(1, -1).map((p, i) => {
      const [from, to] = [route[i], route[i + 2]];
      const backslash = Math.sign(to.x - p.x) === Math.sign(p.y - from.y)
        && Math.sign(to.y - p.y) === Math.sign(p.x - from.x);
      return at('mirror', p, s.id, i, backslash);
    });
    for (const p of [...route, ...GALLERY_DECOYS.map(stand)]) s.claim(p.x, p.y, 0.35);
    if (!chest(s, b, use)) return false;
    const waysOut = ways(s, (level) => {
      const decoys = GALLERY_DECOYS.slice(0, 3 + level).map((p, i) => at('mirror', stand(p), s.id, mirrors.length + i, dice.chance(0.5)));
      // Keep a witnessed solution for every layout, then start five to seven true turns away from it.
      if (!trace([lens, eye, ...mirrors, ...decoys]).hit) return null;
      const turned = new Set(dice.shuffled(mirrors).slice(0, 5 + level));
      return { things: [lens, eye, ...mirrors.map((m) => ({ ...m, on: turned.has(m) ? !m.on : m.on })), ...decoys], params: { seconds: 180 } };
    });
    if (!waysOut) return false;
    b.puzzle('beam', s.id, mid.x, mid.y, { ways: waysOut });
    return true;
  },
};

export const PUZZLES: Record<PuzzleKind, SpecialKind> = {
  lamps: { name: 'The Lamp Room', role: 'puzzle', w: [15, 18], h: [12, 14], shapes: ['cut', 'cross', 'plain'], floor: Tile.Flagstone, hanging: 'chains', set: made('lamps', lamps, dress.pillars) },
  crossed: { name: 'The Chalked Room', role: 'puzzle', w: [15, 17], h: [12, 14], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'chains', set: made('crossed', (s, _b, d) => crossed(s, d), dress.bones) },
  ember: { name: 'The Cold Hearth', role: 'puzzle', w: [16, 18], h: [13, 15], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'banner', set: made('ember', ember, dress.pillars) },
  plates: {
    name: 'The Weighing Room', role: 'puzzle', w: [15, 17], h: [13, 13], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner',
    set: (s, b, dice, use) => {
      const out = weights(s, dice, use, b, false);
      if (!out) return false;
      b.puzzle('plates', s.id, hub(s).x, hub(s).y, { ways: out });
      s.litter('rubble', 2, 2);
      return true;
    },
  },
  signs: {
    name: 'The Marked Stones', role: 'puzzle', w: [15, 17], h: [13, 13], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner',
    set: (s, b, dice, use) => {
      const out = weights(s, dice, use, b, true);
      if (!out) return false;
      b.puzzle('signs', s.id, hub(s).x, hub(s).y, { ways: out });
      s.litter('rubble', 2, 2);
      return true;
    },
  },
  bells: { name: 'The Bell Room', role: 'puzzle', w: [15, 18], h: [12, 14], shapes: ['round', 'plain', 'cut'], floor: Tile.Planks, hanging: null, set: made('bells', (s, _b, d) => bells(s, d), dress.hold) },
  echo: { name: 'The Echoing Gallery', role: 'puzzle', w: [15, 18], h: [12, 14], shapes: ['round', 'plain', 'cut'], floor: Tile.Planks, hanging: 'banner', set: made('echo', (s, _b, d) => echo(s, d), dress.bones) },
  count: { name: 'The Tallow Room', role: 'puzzle', w: [15, 17], h: [12, 13], shapes: ['plain', 'cut'], floor: Tile.Planks, hanging: null, set: made('count', (s, _b, d) => count(s, d), dress.bones) },
  floor: {
    name: 'The Spiked Floor', role: 'puzzle', w: [9, 11], h: [14, 14], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'chains', sides: ['n'],
    set: (s, b, dice, use) => {
      const { grid, side } = floorGrid(s, b, use);
      const out = ways(s, (i) => ({ things: [], params: { seconds: [4, 2.6, 1.7][i], grid: { ...grid, path: pathAcross(dice, grid.x0, grid.y0, grid.x1, grid.y1, [0.5, 0.72, 0.92][i]) } } }));
      if (!out) return false;
      b.puzzle('floor', s.id, side.x, side.y, { ways: out });
      s.stack('barrel', 1);
      s.litter('bones', 2, 2);
      return true;
    },
  },
  waves: {
    name: 'The Rising Spikes', role: 'puzzle', w: [9, 11], h: [14, 14], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'chains', sides: ['n'],
    set: (s, b, _dice, use) => {
      const { grid, side } = floorGrid(s, b, use);
      const out = ways(s, (i) => ({ things: [at('lever', side, s.id)], params: { seconds: [2.8, 2.3, 2][i], reach: [0.3, 0.4, 0.5][i], pace: 0.3, grid: { ...grid, path: [] } } }));
      if (!out) return false;
      b.puzzle('waves', s.id, side.x, side.y, { ways: out });
      s.litter('bones', 2, 2);
      return true;
    },
  },
  steps: { name: 'The Penance Floor', role: 'puzzle', w: [14, 16], h: [13, 13], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner', set: made('steps', (s, _b, d) => steps(s, d), dress.bones) },
  wisp: { name: 'The Wandering Light', role: 'puzzle', w: [16, 18], h: [13, 15], shapes: ['cut', 'round', 'plain'], floor: Tile.Flagstone, hanging: null, set: made('wisp', (s, _b, d) => wisp(s, d), dress.bones) },
  beam: { name: 'The Glass Room', role: 'puzzle', w: [17, 19], h: [13, 15], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner', set: made('beam', (s, _b, d) => beam(s, d), dress.none) },
  impostor: { name: 'The Hall of Armour', role: 'puzzle', w: [16, 18], h: [12, 14], shapes: ['plain', 'cut'], floor: Tile.Planks, hanging: 'banner', set: made('impostor', (s, _b, d) => impostor(s, d), dress.none) },
  pairs: { name: 'The Paired Stones', role: 'puzzle', w: [15, 17], h: [12, 13], shapes: ['plain'], floor: Tile.Flagstone, hanging: null, set: made('pairs', (s, _b, d) => pairs(s, d), dress.bones) },
  skulls: { name: 'The Bone Chapel', role: 'puzzle', w: [13, 15], h: [11, 12], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'chains', set: made('skulls', skulls, dress.bones) },
};
