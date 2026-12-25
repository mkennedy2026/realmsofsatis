/** The rooms that are not simply a fight: things to work out, a merchant, two vaults of which you may have one, an altar, a spring, a thief, and the dens of the lesser bosses. */
import type { Dice } from '../dice';
import type { EnemyTypeId } from '../types';
import type { DungeonBuilder } from './builder';
import type { RoomKind } from './kinds';
import type { Plan } from './layout';
import type { Side } from './shapes';
import type { Site } from './site';
import { Tile, type ChestSpot, type PuzzleSpot, type RoomRole } from './types';

export interface SpecialKind extends Plan {
  name: string;
  role: RoomRole;
  floor: Tile;
  hanging: 'chains' | 'banner' | null;
  /** Which sides of the room it is reached from it may lie on. */
  sides?: Side[];
  /** False if it could not be fitted in this time. */
  set: (s: Site, b: DungeonBuilder, dice: Dice, use: ChestSpot['use']) => boolean;
}

interface Spot {
  x: number;
  y: number;
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

function chest(s: Site, b: DungeonBuilder, use: ChestSpot['use']): Spot | null {
  const at = s.chest();
  if (at) b.chest(at.x, at.y, s.id, use);
  return at;
}

/** Length of the shortest walk that takes them all in. */
export function tour(spots: readonly Spot[]): number {
  const go = (at: Spot | null, left: readonly Spot[]): number => (left.length ? Math.min(...left.map((next, i) => (at ? gap(at, next) : 0) + go(next, left.filter((_, j) => j !== i)))) : 0);
  return go(null, spots);
}

/** Metres a second that a lamp allows for, seconds for each blow, and seconds to spare. */
const PACE = 3.2;
const BLOW = 0.35;
const SPARE = 1.3;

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

/** The stones that hold: up from the south edge a row or two at a time, and some way along between. */
export function pathAcross(dice: Dice, x0: number, y0: number, x1: number, y1: number): Spot[] {
  let x = dice.whole(x0 + 1, x1 - 1);
  const out: Spot[] = [];
  for (let y = y1; y >= y0; y--) {
    out.push({ x, y });
    if (y === y0 || !dice.chance(0.72)) continue;
    let to = dice.whole(x0, x1);
    if (Math.abs(to - x) < 2) to = x > (x0 + x1) / 2 ? dice.whole(x0, x - 2) : dice.whole(x + 2, x1);
    while (x !== to) out.push({ x: (x += Math.sign(to - x)), y });
  }
  return out;
}

export const PUZZLES: Record<PuzzleSpot['kind'], SpecialKind> = {
  lamps: {
    name: 'The Lamp Room', role: 'puzzle', w: [15, 18], h: [12, 14], shapes: ['cut', 'cross', 'plain'], floor: Tile.Flagstone, hanging: 'chains',
    set: (s, b, dice, use) => {
      const at = chest(s, b, use);
      const lamps = s.spread(4, 0.34);
      if (!at || !lamps) return false;
      lamps.forEach((l, i) => b.thing('lamp', l.x, l.y, s.id, i));
      b.puzzle('lamps', s.id, s.hub.x + 0.5, s.hub.y + 0.5, { seconds: Math.round((tour(lamps) / PACE + BLOW * 3 + SPARE) * 10) / 10 });
      s.columns('pillar', dice.between(5.5, 7));
      s.litter('rubble', 2, 2);
      s.litter('bones', 1, 2);
      return true;
    },
  },
  bells: {
    name: 'The Bell Room', role: 'puzzle', w: [15, 18], h: [12, 14], shapes: ['round', 'plain', 'cut'], floor: Tile.Planks, hanging: null,
    set: (s, b, dice, use) => {
      const at = chest(s, b, use);
      const bells = s.spread(4, 0.3);
      if (!at || !bells) return false;
      bells.forEach((l, i) => b.thing('bell', l.x, l.y, s.id, i));
      b.puzzle('bells', s.id, s.hub.x + 0.5, s.hub.y + 0.5, { order: dice.shuffled([0, 1, 2, 3]) });
      s.litter('ropecoil', 3);
      s.stack('barrel', 1);
      s.stack('crate', 1);
      s.litter('bones', 1, 2);
      return true;
    },
  },
  plates: {
    name: 'The Weighing Room', role: 'puzzle', w: [14, 16], h: [12, 13], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'banner',
    set: (s, b, dice, use) => {
      const { x0, y0, x1, y1 } = s.room;
      const at = chest(s, b, use);
      if (!at) return false;
      const solid = new Set<string>();
      const key = (x: number, y: number) => `${x},${y}`;
      // Nothing is left in a doorway, or in front of the chest.
      for (const d of s.doors) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) solid.add(key(Math.floor(d.x) + dx, Math.floor(d.y) + dy));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) solid.add(key(Math.floor(at.x) + dx, Math.floor(at.y) + dy));
      // What it leaves behind will lie in the middle.
      solid.add(key(s.hub.x, s.hub.y));
      const inner = (x: number, y: number, edge: number) => x >= x0 + edge && x <= x1 - edge && y >= y0 + edge && y <= y1 - edge && !solid.has(key(x, y));
      const spot = (edge: number): Spot => ({ x: dice.whole(x0 + edge, x1 - edge), y: dice.whole(y0 + edge, y1 - edge) });
      const pillars: Spot[] = [];
      for (let i = 0; i < 60 && pillars.length < 4; i++) {
        const p = spot(3);
        if (!inner(p.x, p.y, 3) || pillars.some((o) => gap(o, p) < 3.5)) continue;
        pillars.push(p);
      }
      for (const p of pillars) {
        solid.add(key(p.x, p.y));
        s.put('pillar', p.x + 0.5, p.y + 0.5);
      }
      for (let i = 0; i < 200; i++) {
        const plates = [spot(2), spot(2), spot(2)];
        if (plates.some((p, k) => !inner(p.x, p.y, 2) || plates.slice(k + 1).some((o) => gap(o, p) < 4))) continue;
        const open = (more: Spot[]) => (x: number, y: number) => inner(x, y, 0) && !more.some((o) => o.x === x && o.y === y);
        // The second is worked out as if the first were home, and the first with the second still where it starts.
        const second = pullBack(plates[1], dice, open([plates[0]]));
        const first = second && pullBack(plates[0], dice, open([second]));
        if (!first || !second || gap(first, second) < 3 || [first, second].some((o) => !inner(o.x, o.y, 1) || plates.some((p) => gap(p, o) < 1.5))) continue;
        plates.forEach((p, k) => b.thing('plate', p.x + 0.5, p.y + 0.5, s.id, k));
        [first, second].forEach((p, k) => b.thing('block', p.x + 0.5, p.y + 0.5, s.id, k));
        for (const p of [...plates, first, second]) s.claim(p.x + 0.5, p.y + 0.5, 0.6);
        b.puzzle('plates', s.id, s.hub.x + 0.5, s.hub.y + 0.5);
        s.litter('rubble', 2, 2);
        return true;
      }
      return false;
    },
  },
  floor: {
    name: 'The Spiked Floor', role: 'puzzle', w: [9, 11], h: [14, 14], shapes: ['plain'], floor: Tile.Flagstone, hanging: 'chains', sides: ['n'],
    set: (s, b, dice, use) => {
      const { x0, y0, x1, y1 } = s.room;
      const mid = Math.floor((x0 + x1) / 2);
      const grid = { x0, y0: y0 + 4, x1, y1: y1 - 4 };
      s.reserve(x0, grid.y0 - 1, x1, grid.y1 + 1);
      s.claim(mid + 0.5, y0 + 0.7, 0.42);
      s.claim(mid + 0.5, y0 + 1.7, 0.3);
      b.chest(mid + 0.5, y0 + 0.7, s.id, use);
      b.puzzle('floor', s.id, mid + 2.5, y0 + 1.9, { grid: { ...grid, path: pathAcross(dice, grid.x0, grid.y0, grid.x1, grid.y1) } });
      s.claim(mid + 2.5, y0 + 1.9, 0.5);
      s.stack('barrel', 1);
      s.litter('bones', 2, 2);
      return true;
    },
  },
};

export const MERCHANT: SpecialKind = {
  name: "The Trader's Den", role: 'merchant', w: [13, 14], h: [9, 10], shapes: ['plain'], floor: Tile.Planks, hanging: 'banner', sides: ['n', 'e', 'w'],
  set: (s, b) => {
    const { x0, y0, x1 } = s.room;
    const mid = (x0 + x1 + 1) / 2;
    s.reserve(x0 + 2, y0, x1 - 2, y0 + 5);
    s.put('trader', mid, y0 + 1.3);
    for (const i of [0, 1, 2, 3]) {
      const x = mid + (i - 1.5) * 2.1;
      b.thing('ware', x, y0 + 3.2, s.id, i);
      s.claim(x, y0 + 3.2, 0.34);
    }
    s.stack('barrel', 1);
    s.stack('crate', 2);
    s.litter('ropecoil');
    return true;
  },
};

/** The first holds a power, the second arms. */
export const VAULTS: SpecialKind[] = [
  {
    name: 'The Relic Vault', role: 'vault', w: [9, 10], h: [8, 9], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'banner',
    set: (s, b) => {
      s.litter('bones', 1, 2);
      return chest(s, b, 'power') !== null;
    },
  },
  {
    name: 'The Arms Vault', role: 'vault', w: [9, 10], h: [8, 9], shapes: ['cut', 'plain'], floor: Tile.Flagstone, hanging: 'chains',
    set: (s, b) => {
      const at = chest(s, b, 'arms');
      s.back('weaponrack', 2);
      return at !== null;
    },
  },
];

function centre(s: Site): Spot {
  return { x: (s.room.x0 + s.room.x1 + 1) / 2, y: (s.room.y0 + s.room.y1 + 1) / 2 };
}

/** One of these is in each dungeon. */
export const SHRINES: SpecialKind[] = [
  {
    name: 'The Blood Altar', role: 'shrine', w: [11, 13], h: [10, 11], shapes: ['round', 'cut'], floor: Tile.Flagstone, hanging: 'chains',
    set: (s, b) => {
      const { x, y } = centre(s);
      b.thing('altar', x, y, s.id);
      s.claim(x, y, 0.55);
      s.litter('bones', 4, 2);
      return true;
    },
  },
  {
    name: 'The Spring', role: 'shrine', w: [11, 13], h: [10, 11], shapes: ['round', 'cut'], floor: Tile.Flagstone, hanging: null,
    set: (s, b) => {
      const { x, y } = centre(s);
      b.thing('fountain', x, y, s.id);
      s.claim(x, y, 0.7);
      s.litter('rubble', 2, 2);
      return true;
    },
  },
  {
    name: 'The Counting Room', role: 'shrine', w: [14, 16], h: [11, 13], shapes: ['plain', 'cut'], floor: Tile.Planks, hanging: 'banner',
    set: (s) => {
      s.table(2);
      s.stack('crate', 2);
      s.stack('barrel', 1);
      s.columns('mast', 7);
      s.foe('thief');
      return true;
    },
  },
];

const den = (name: string, master: EnemyTypeId[], floor: Tile, hanging: RoomKind['hanging'], dress: RoomKind['dress']): RoomKind => ({
  name, role: 'lair', w: [18, 21], h: [14, 16], shapes: ['cut', 'plain'], floor, hanging, lamp: 'brazier', dress, foes: [master], more: [],
});

/** One of the lesser bosses keeps a den in each dungeon. */
export const LAIRS: RoomKind[] = [
  den("The Warlord's Hold", ['warlord'], Tile.Flagstone, 'banner', (s) => {
    s.back('weaponrack', 2);
    s.columns('pillar', 8);
    s.litter('bones', 2, 2);
  }),
  den("The Bonecaller's Pit", ['bonecaller'], Tile.Earth, 'chains', (s) => {
    s.back('sarcophagus', 1);
    s.columns('pillar', 8);
    s.litter('bones', 7, 2);
  }),
  den('The Iron Court', ['twin', 'twin'], Tile.Flagstone, 'banner', (s) => {
    s.columns('pillar', 7);
    s.litter('rubble', 2, 2);
    s.litter('bones', 1, 2);
  }),
];
