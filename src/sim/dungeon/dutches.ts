/**
 * Level 1: a keep the sea has got into, with a dead captain's crew living in it.
 *
 * Put together afresh from a seed. What never changes: you come in from the road at the
 * bottom, through the gatehouse; three rooms far from one another hold the pieces of the
 * key; the captain's hall lies at the far end behind its gate; and one room has a cracked
 * wall with a hoard behind it. Everything else, and what stands in it, is chance.
 */
import { CollisionMap } from '../collision';
import { Dice } from '../dice';
import { Nav } from '../nav';
import { DungeonBuilder } from './builder';
import { ALWAYS, GATEHOUSE, SOMETIMES, type RoomKind } from './kinds';
import { Layout, type Placed, type Plan } from './layout';
import { outline, type Side } from './shapes';
import { Site } from './site';
import { Tile, type Dungeon } from './types';

const SOUTH = Math.PI / 2;
/** How many of the rooms that are not in every dungeon this one has. */
const OTHERS = 8;
/** Rooms that lock behind you, besides the captain's own. */
const LOCKED = 3;
const KEYS = 3;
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
  for (const kind of dice.shuffled([...ALWAYS, ...dice.shuffled(SOMETIMES).slice(0, OTHERS)])) {
    const room = layout.attach(kind, { from: [...kinds.keys()].filter((r) => r.doors.length < 4), sides: ROUND, length: [4, 8] });
    if (!room) return null;
    kinds.set(room, kind);
    if (kind.note !== 'chaplain') continue;
    chapel = room;
    hoard = layout.attach(HOARD, { from: [room], sides: ['n'], length: [5, 5], width: 2 });
  }
  if (!chapel || !hoard) return null;
  const rooms = [...kinds.keys()];

  // The hall goes on the far side of whichever room is furthest in and has the space above it.
  let depth = layout.distances(road);
  const area = (r: Placed) => r.outline.floor.reduce((n, f) => n + f, 0);
  let hall: Placed | null = null;
  for (const from of [...rooms].sort((a, b) => depth.get(b)! - depth.get(a)!)) {
    if (from === chapel || depth.get(from)! < 4) continue;
    hall = layout.attach(HALL, { from: [from], sides: ['n'], length: [6, 9], at: 11, tries: 40 });
    if (hall) break;
  }
  if (!hall) return null;
  layout.shortcuts(rooms, dice.whole(3, 5));
  if (layout.rooms.reduce((n, r) => n + area(r), 0) + layout.passages.reduce((n, p) => n + (p.x1 - p.x0 + 1) * (p.y1 - p.y0 + 1), 0) < FLOOR) return null;
  depth = layout.distances(road);
  const deep = (r: Placed) => depth.get(r)!;

  // Which rooms lock, and which hold the key.
  const before = hall.doors[0].passage.a;
  const locked = dice.shuffled(rooms.filter((r) => deep(r) >= 2 && r !== chapel && r !== before && area(r) >= 170)).slice(0, LOCKED);
  if (locked.length < LOCKED) return null;
  const apart = new Map(rooms.map((r) => [r, layout.distances(r)]));
  let keys: Placed[] = [];
  let bestSpread = -1;
  for (let t = 0; t < 40; t++) {
    const three = dice.shuffled(rooms.filter((r) => deep(r) >= 2)).slice(0, KEYS);
    const gaps = three.flatMap((a, i) => three.slice(i + 1).map((b) => apart.get(a)!.get(b)!));
    const behind = three.filter((r) => locked.includes(r)).length;
    const spread = Math.min(...gaps) * 2 + Math.min(...three.map(deep)) + (behind === 1 ? 2 : 0) + dice.roll();
    if (three.length === KEYS && spread > bestSpread) [keys, bestSpread] = [three, spread];
  }

  const { width, height } = layout.settle({ left: 7, top: 6, right: 7, bottom: 16 });
  const b = new DungeonBuilder(width, height, seed);
  const id = new Map<Placed, number>([[road, b.room('The Pine Road', road.x0, road.y0, road.x1, road.y1, Tile.Earth)]]);
  for (const [r, kind] of kinds) id.set(r, b.room(kind.name, r.x0, r.y0, r.x1, r.y1, kind.floor, r.outline));
  id.set(hall, b.room("The Captain's Hall", hall.x0, hall.y0, hall.x1, hall.y1, Tile.Flagstone, hall.outline));
  const way = hoard.doors[0].passage;
  for (const p of layout.passages) if (p !== way) b.carve(p.x0, p.y0, p.x1, p.y1);

  dressRoad(b, road);
  for (const [r, kind] of kinds) {
    const site = new Site(b, dice, r, id.get(r)!);
    kind.dress(site);
    const chest = site.chest();
    if (chest) b.chest(chest.x, chest.y, id.get(r)!, keys.includes(r) ? 'key' : locked.includes(r) ? 'prize' : 'any');
    else if (keys.includes(r)) return null;
    site.light(kind.hanging, kind.lamp);
    if (kind.note) {
      const at = site.page();
      if (!at) return null;
      b.note(kind.note, at.x, at.y);
    }
    const more = r === gatehouse ? 0 : Math.min(2, Math.floor((deep(r) - 1) / 2)) + (locked.includes(r) ? 2 : 0);
    const foes = [...dice.pick(kind.foes)];
    for (let i = 0; i < more; i++) foes.push(dice.pick(kind.more));
    // A room that locks looks empty. They come out in two halves once the bars are down.
    foes.forEach((type, i) => site.foe(type, !locked.includes(r) ? 0 : i < foes.length / 2 ? 1 : 2));
  }
  dressHall(b, hall, id.get(hall)!);

  for (const r of [...locked, hall]) for (const door of r.doors) b.barrier('bars', door.x0, door.y0, door.x1, door.y1, id.get(r)!);
  const last = hall.doors[0].passage;
  b.barrier('gate', last.x0, last.y0 + 2, last.x1, last.y0 + 2, id.get(before)!);
  b.note('log', last.x1 + 0.3, last.y1 + 0.3);
  setTraps(b, dice, layout, [road.doors[0].passage, last, way], gatehouse);

  b.barrier('cracked', way.x0, way.y1, way.x1, way.y1, id.get(chapel)!);
  const { x0, y0, x1, y1 } = hoard;
  b.secret(() => {
    const at = b.room("The Smugglers' Hoard", x0, y0, x1, y1, Tile.Planks);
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
