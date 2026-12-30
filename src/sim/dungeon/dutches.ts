/**
 * Level 1: a keep the sea has got into, with a dead captain's crew living in it.
 *
 * Put together afresh from a seed. What never changes: you come in from the road at the
 * bottom, through the gatehouse; one of the lesser bosses and two other fighting rooms
 * hold the pieces of the key; the captain's hall lies at the far end behind its
 * gate; and one room has a cracked wall with a hoard behind it. Off to the sides there are
 * always more puzzles, a trader, two vaults of which you may open one, and a shrine or a
 * thief. Everything else, and what stands in it, is chance.
 */
import { CollisionMap } from '../collision';
import { ELITE_IDS, MOD_IDS, type EliteId } from '../data/hazards';
import { Dice } from '../dice';
import { Nav } from '../nav';
import { DungeonBuilder } from './builder';
import { ALWAYS, GATEHOUSE, SOMETIMES, type RoomKind } from './kinds';
import { Layout, type Placed, type Plan } from './layout';
import { outline, type Side } from './shapes';
import { Site } from './site';
import { PUZZLES } from './puzzles';
import { LAIRS, MERCHANT, SHRINES, VAULTS, type SpecialKind } from './special';
import { Tile, type Dungeon, type ThingSpot } from './types';

const SOUTH = Math.PI / 2;
/** How many of the rooms that are not in every dungeon this one has. */
const OTHERS = 5;
/** How many of the kinds of puzzle. */
const WORKED = 4;
/** Rooms that lock behind you, besides the captain's own and the den of whoever else is about. */
const LOCKED = 3;
/** Foes a cut above the rest, each in a room of its own, and the share of rooms that have something about them. */
const ELITES = 2;
const ODD = 0.42;
/** How many passages in it starts in earnest. Nearer than that nothing locks, nothing is odd, nobody stands out, and there is one fewer in each room. */
const EARNEST = 3;
/** The least floor worth calling a level: three times what it was when it was the same every time. */
const FLOOR = 4600;

const HALL: Plan = { w: [26, 26], h: [17, 17], shapes: ['cut'] };
const HOARD: Plan = { w: [9, 11], h: [6, 7], shapes: ['plain'] };
const ROUND: Side[] = ['n', 'e', 'w', 's'];

export function buildDutchesDungeon(seed = 1): Dungeon {
  for (let attempt = 0; attempt < 200; attempt++) {
    const d = assemble(new Dice(seed + attempt * 0x10001), seed);
    if (d && sound(d)) return d;
  }
  throw new Error(`No dungeon came of seed ${seed}`);
}

/** Whether everything in it can be got to. A foe who cannot be is sent home; anything else spoils the lot. */
function sound(d: Dungeon): boolean {
  const { x, y } = d.playerSpawns[0];
  const steps = new Nav(new CollisionMap(d)).steps(x, y);
  const reach = (px: number, py: number) => steps(px, py) >= 0;
  d.enemySpawns = d.enemySpawns.filter((e) => reach(e.x, e.y));
  // A room that locks has to be worth locking.
  const few = d.barriers.some((b) => b.kind === 'bars' && !d.rooms[b.roomId!].role && d.enemySpawns.filter((e) => e.roomId === b.roomId).length < 4);
  if (few || d.enemySpawns.filter((e) => e.elite).length < ELITES) return false;
  return [...d.notes, ...d.chestSpots.map((c) => ({ x: c.x, y: c.y + 0.95 }))].every((p) => reach(p.x, p.y));
}

/** Null if the pieces did not fit together this time. */
function assemble(dice: Dice, seed: number): Dungeon | null {
  const layout = new Layout(dice);
  const kinds = new Map<Placed, RoomKind>();

  const road = layout.begin(outline('plain', 16, 8, dice));
  const gatehouse = layout.attach(GATEHOUSE, { from: [road], sides: ['n'], length: [5, 5] });
  if (!gatehouse) return null;
  kinds.set(gatehouse, GATEHOUSE);
  let chapel: Placed | null = null;
  let hoard: Placed | null = null;
  const order = dice.shuffled([...ALWAYS, ...dice.shuffled(SOMETIMES).slice(0, OTHERS)]);
  // Somewhere in the second half, so that it lies some way in.
  const lair = dice.pick(LAIRS);
  order.splice(dice.whole(5, 8), 0, lair);
  for (const kind of order) {
    const room = layout.attach(kind, { from: [...kinds.keys()].filter((r) => r.doors.length < 4), sides: ROUND, length: [4, 8] });
    if (!room) return null;
    kinds.set(room, kind);
    if (kind.note !== 'chaplain') continue;
    chapel = room;
    hoard = layout.attach(HOARD, { from: [room], sides: ['n'], length: [5, 5], width: 2 });
  }
  if (!chapel || !hoard) return null;
  const rooms = [...kinds.keys()];
  const den = rooms.find((r) => kinds.get(r) === lair)!;

  // The hall goes on the far side of whichever room is furthest in and has the space above it.
  let depth = layout.distances(road);
  const area = (r: Placed) => r.outline.floor.reduce((n, f) => n + f, 0);
  let hall: Placed | null = null;
  for (const from of [...rooms].sort((a, b) => depth.get(b)! - depth.get(a)!)) {
    if (from === chapel || from === den || depth.get(from)! < 4) continue;
    hall = layout.attach(HALL, { from: [from], sides: ['n'], length: [6, 9], at: 11, tries: 40 });
    if (hall) break;
  }
  if (!hall) return null;
  layout.shortcuts(rooms, dice.whole(3, 5));

  // Rooms off to the side, with one way in and out.
  const special = new Map<Placed, SpecialKind>();
  const aside = (kind: SpecialKind, from = rooms.filter((r) => r !== den && r.doors.length < 4)): Placed | null => {
    const room = from.length ? layout.attach(kind, { from, sides: kind.sides ?? ROUND, length: [4, 7] }) : null;
    if (room) special.set(room, kind);
    return room;
  };
  const fork = dice.shuffled(rooms.filter((r) => r !== den && r !== gatehouse && r.doors.length < 3)).find((from) => {
    const [had, dug] = [new Set(layout.rooms), layout.passages.length];
    if (VAULTS.every((kind) => aside(kind, [from]))) return true;
    for (const r of [...special.keys()].filter((o) => !had.has(o))) special.delete(r);
    layout.undo(had, dug);
    return false;
  });
  if (!fork) return null;
  const vaults = [...special.keys()];
  for (const kind of dice.shuffled(Object.values(PUZZLES)).slice(0, WORKED)) {
    const room = aside(kind);
    if (!room) return null;
  }
  if (!aside(MERCHANT) || !aside(dice.pick(SHRINES))) return null;
  if (layout.rooms.reduce((n, r) => n + area(r), 0) + layout.passages.reduce((n, p) => n + (p.x1 - p.x0 + 1) * (p.y1 - p.y0 + 1), 0) < FLOOR) return null;
  depth = layout.distances(road);
  const deep = (r: Placed) => depth.get(r)!;
  const share = (r: Placed) => Number(Math.min(1, deep(r) / deep(hall!)).toFixed(3));
  if (deep(den) < EARNEST) return null;

  // Which rooms lock, and which hold the key.
  const before = hall.doors[0].passage.a;
  const locked = dice.shuffled(rooms.filter((r) => deep(r) >= EARNEST && r !== den && r !== chapel && r !== before && area(r) >= 170)).slice(0, LOCKED);
  if (locked.length < LOCKED) return null;
  // One piece in the den and two in the main rooms, as far from one another as may be.
  const fromDen = layout.distances(den);
  let keys: Placed[] = [];
  let bestSpread = -1;
  const candidates = rooms.filter((r) => r !== den && deep(r) >= 2);
  // Use the same number of rolls as the old room scoring so that moving the key doesn't re-roll enemies and furniture.
  const jitter = candidates.map(() => Math.max(...Array.from({ length: WORKED }, () => dice.between(0, 2))));
  for (const [i, first] of candidates.entries()) {
    const fromFirst = layout.distances(first);
    for (const [j, r] of candidates.entries()) {
      if (j <= i) continue;
      const spread = Math.min(fromDen.get(first)!, fromDen.get(r)!, fromFirst.get(r)!) * 2 + Math.min(deep(first), deep(r)) + (jitter[i] + jitter[j]) / 2;
      if (spread > bestSpread) [keys, bestSpread] = [[den, first, r], spread];
    }
  }
  if (!keys.length) return null;

  // Who is a cut above the rest, and which rooms have something about them.
  const fights = rooms.filter((r) => r !== den && r !== gatehouse);
  const elites = new Map<Placed, EliteId>();
  for (const r of dice.shuffled(fights.filter((o) => deep(o) >= EARNEST && !locked.includes(o))).slice(0, ELITES)) elites.set(r, dice.pick(ELITE_IDS));
  if (elites.size < ELITES) return null;
  const mods = new Map(fights.filter((r) => deep(r) >= EARNEST && dice.chance(ODD)).map((r) => [r, dice.pick(MOD_IDS)]));

  const { width, height } = layout.settle({ left: 7, top: 6, right: 7, bottom: 16 });
  const b = new DungeonBuilder(width, height, seed);
  const id = new Map<Placed, number>([[road, b.room('The Pine Road', road.x0, road.y0, road.x1, road.y1, Tile.Earth, undefined, { depth: 0 })]]);
  for (const [r, kind] of kinds) id.set(r, b.room(kind.name, r.x0, r.y0, r.x1, r.y1, kind.floor, r.outline, { depth: share(r), ...(kind.role ? { role: kind.role } : {}), ...(mods.has(r) ? { mod: mods.get(r) } : {}) }));
  for (const [r, kind] of special) id.set(r, b.room(kind.name, r.x0, r.y0, r.x1, r.y1, kind.floor, r.outline, { depth: share(r), role: kind.role }));
  id.set(hall, b.room("The Captain's Hall", hall.x0, hall.y0, hall.x1, hall.y1, Tile.Flagstone, hall.outline, { depth: 1, role: 'hall' }));
  const way = hoard.doors[0].passage;
  for (const p of layout.passages) if (p !== way) b.carve(p.x0, p.y0, p.x1, p.y1);

  dressRoad(b, road);
  for (const [r, kind] of special) {
    const site = new Site(b, dice, r, id.get(r)!);
    if (!kind.set(site, b, dice, 'prize')) return null;
    site.light(kind.hanging);
  }
  // What order the bells go in is written down in some other room, if there are bells.
  const bells = b.puzzleOf('bells');
  const told = bells < 0 ? null : dice.pick(fights.filter((r) => !locked.includes(r)));
  // And the bones the Bone Chapel wants lie in others.
  const bones = b.puzzleOf('skulls');
  const graves = bones < 0 ? [] : dice.shuffled(fights.filter((r) => !locked.includes(r) && r !== told)).slice(0, 3);
  if (bones >= 0 && graves.length < 3) return null;
  const skulls: ThingSpot[] = [];
  for (const [r, kind] of kinds) {
    const site = new Site(b, dice, r, id.get(r)!);
    kind.dress(site);
    if (r === told) {
      const at = site.slab();
      if (!at) return null;
      b.thing('tablet', at.x, at.y, id.get(r)!, bells);
    }
    if (graves.includes(r)) {
      const at = site.page();
      if (!at) return null;
      skulls.push({ kind: 'skull', x: at.x, y: at.y, roomId: id.get(r)!, mark: skulls.length });
    }
    const chest = site.chest();
    if (!chest) return null;
    b.chest(chest.x, chest.y, id.get(r)!, keys.includes(r) ? 'key' : locked.includes(r) ? 'prize' : 'any');
    site.light(kind.hanging, kind.lamp, mods.get(r) === 'dark');
    if (r === den) {
      if (!site.master(kind.foes[0])) return null;
      continue;
    }
    if (kind.note) {
      const at = site.page();
      if (!at) return null;
      b.note(kind.note, at.x, at.y);
    }
    const more = r === gatehouse ? 0 : Math.min(2, Math.floor((deep(r) - 1) / 2)) + (locked.includes(r) ? 2 : 0);
    const foes = [...dice.pick(kind.foes)];
    for (let i = 0; i < more; i++) foes.push(dice.pick(kind.more));
    if (r !== gatehouse && deep(r) < EARNEST) foes.splice(dice.whole(0, foes.length - 1), 1);
    // A room that locks looks empty. They come out in two halves once the bars are down.
    // Whoever is a cut above the rest is on dry land, where you can see it coming.
    const first = elites.has(r) ? Math.max(0, foes.findIndex((type) => type !== 'sailor')) : -1;
    foes.forEach((type, i) => site.foe(type, !locked.includes(r) ? 0 : i < foes.length / 2 ? 1 : 2, i === first ? elites.get(r) : undefined));
  }
  dressHall(b, hall, id.get(hall)!);
  if (bones >= 0) b.strew(bones, skulls);

  for (const r of [...locked, den, hall, ...vaults]) for (const door of r.doors) b.barrier('bars', door.x0, door.y0, door.x1, door.y1, id.get(r)!);
  b.fork(id.get(vaults[0])!, id.get(vaults[1])!);
  const last = hall.doors[0].passage;
  b.barrier('gate', last.x0, last.y0 + 2, last.x1, last.y0 + 2, id.get(before)!);
  b.note('log', last.x1 + 0.3, last.y1 + 0.3);
  setTraps(b, dice, layout, [road.doors[0].passage, last, way], gatehouse);

  b.barrier('cracked', way.x0, way.y1, way.x1, way.y1, id.get(chapel)!);
  const { x0, y0, x1, y1 } = hoard;
  b.secret(() => {
    const at = b.room("The Smugglers' Hoard", x0, y0, x1, y1, Tile.Planks, undefined, { depth: share(hoard) });
    b.carve(way.x0, way.y0, way.x1, way.y1, Tile.Planks);
    const site = new Site(b, dice, hoard, at);
    const chests = [site.chest(), site.chest()];
    for (const c of chests) if (c) b.chest(c.x, c.y, at, 'secret');
    site.stack('barrel', 1);
    site.stack('crate', 1);
    site.litter('ropecoil');
    site.litter('bones', 1, 2);
    site.light(null);
    const page = site.page();
    if (page) b.note('smuggler', page.x, page.y);
  });
  const d = b.build();
  return d.notes.length === ALWAYS.length + 4 ? d : null;
}

/** The road up to the gate, where everyone starts. This part is the same every time. */
function dressRoad(b: DungeonBuilder, road: Placed): void {
  const [x, y] = [road.x0, road.y0];
  const door = road.doors[0].passage;
  b.carve(x + 3, y + 8, x + 12, y + 8, Tile.Earth);
  b.carve(x - 2, y + 2, x - 1, y + 5, Tile.Earth);
  b.carve(x + 16, y + 1, x + 17, y + 4, Tile.Earth);
  b.carve(Math.max(x, door.x0 - 1), y - 1, Math.min(x + 15, door.x1 + 1), y - 1, Tile.Earth);
  for (let i = 0; i < 2; i++) b.playerSpawn(x + 7.2 + i * 1.6, y + 6.4);
  for (let i = 0; i < 2; i++) b.playerSpawn(x + 6.4 + i * 3.2, y + 7.4);
  b.playerSpawn(x + 8, y + 7.4); // a party is up to five
  b.forest(x - 6, y - 1, x + 21, y + 22); // runs well south, for tall screens
  b.light({ x: x + 3, y: y + 4, h: 4.5, kind: 'moon' });
  b.light({ x: x + 12.5, y: y + 2, h: 4.5, kind: 'moon' });
  b.light({ x: x + 7, y: y + 8, h: 4.5, kind: 'moon' });
  b.torch(door.x0 - 1, y - 2);
  b.torch(door.x1 + 1, y - 2);
  b.prop('campfire', x + 2.6, y + 2.4);
  b.prop('bedroll', x + 1.3, y + 3.6);
  b.prop('crate', x + 1.2, y + 1);
  b.prop('deadtree', x + 13.8, y + 5.6);
  b.prop('rock', x + 0.6, y + 6.6);
  b.prop('rock', x + 14.6, y + 0.8, 1);
  b.prop('bones', x + 11.6, y + 1.2);
  b.prop('rubble', x + 5.6, y + 0.8);
  b.note('carter', x + 4.4, y + 3.2);
  // The trades of the camp, in the order of STATIONS.
  for (const [i, [dx, dy]] of [[2.2, 5.4], [11.2, 4.9], [12.9, 3], [5.4, 5.3]].entries()) b.thing('station', x + dx, y + dy, 0, i);
  // And someone to mind each of them, standing a little behind: the sergeant, the smith, the hermit and the sutler.
  for (const [i, [dx, dy]] of [[1.0, 4.9], [12.5, 5.4], [13.9, 2.4], [5.4, 4.3]].entries()) b.prop('keeper', x + dx, y + dy, i);
}

function dressHall(b: DungeonBuilder, hall: Placed, id: number): void {
  const { x0, y0, x1, y1 } = hall;
  const cx = (x0 + x1 + 1) / 2;
  for (const dx of [-8.5, -4.5, 3.5, 7.5]) b.torch(Math.floor(cx + dx), y0 - 1);
  b.water(x0, y0 + 9, x0 + 4, y1 - 1);
  b.water(x1 - 4, y0 + 9, x1, y1 - 1);
  b.prop('helm', cx, y0 + 1);
  b.exit(cx, y0 + 5);
  for (const side of [-1, 1]) {
    b.prop('lantern', cx + side * 3 - (side > 0 ? 0.6 : 0), y0 + 1.4);
    b.prop('mast', cx + side * 7, y0 + 5);
    b.prop('mast', cx + side * 7, y0 + 11);
    b.prop('cannon', cx + side * 10.4, y0 + 4.6);
    b.prop('lantern', cx + side * 4.6, y1 + 0.2);
    b.prop('lantern', cx + side * 11.6, y0 + 7.6);
    b.prop('ribs', cx + side * 9, y1 - 0.4);
    b.enemy('sailor', cx + side * 11.5, y0 + 10.5, id, side < 0 ? 0 : Math.PI);
    b.enemy('sailor', cx + side * 10.5, y0 + 13, id, side < 0 ? 0 : Math.PI);
  }
  b.prop('wreckage', cx + 9.2, y0 + 7.4);
  b.prop('ropecoil', cx - 9.2, y0 + 7.6);
  b.enemy('dutchman', cx, y0 + 3.2, id, SOUTH);
}

/** Spikes and blades, in about half of the passages. The gatekeeper boasts of his, so one is always near him. */
function setTraps(b: DungeonBuilder, dice: Dice, layout: Layout, spare: object[], gatehouse: Placed): void {
  const own = gatehouse.doors.map((o) => o.passage).filter((p) => !spare.includes(p));
  for (const p of layout.passages) {
    if (spare.includes(p) || (p !== own[0] && !dice.chance(0.45))) {
      if (p.axis === 'x' && p.x1 - p.x0 >= 8) b.torch(Math.floor((p.x0 + p.x1) / 2), p.y0 - 1);
      continue;
    }
    const [mx, my] = [Math.floor((p.x0 + p.x1) / 2), Math.floor((p.y0 + p.y1) / 2)];
    const phase = dice.between(0, 3);
    if (p.axis === 'x') b.spikes(mx, p.y0, mx + 1, p.y1, phase);
    else if (p !== own[0] && dice.chance(0.55)) b.blade(p.x0 + 0.1, p.x1 + 0.9, my + 1, phase);
    else {
      b.spikes(p.x0, my, p.x0 + 1, my + 1, phase);
      b.spikes(p.x0 + 2, my, p.x1, my + 1, phase + 1.6);
    }
  }
}
