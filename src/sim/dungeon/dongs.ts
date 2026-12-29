/**
 * Level 2: Dongs Depths, a mine that was dug too far.
 *
 * Put together afresh from a seed. What never changes: you come down from the pithead camp
 * into the upper workings, the works lie beyond those and the crystal and fire beyond the
 * works; the Forgotten Miner, something to work out and one more room hold the pieces of the
 * key; and King Dong's throne room lies at the bottom behind its gate. Passages only join a
 * working to itself or to the one above, so there is no skipping down.
 */
import { CollisionMap } from '../collision';
import { ENEMIES } from '../data/enemies';
import { ELITE_IDS, ELITE_SIZE, MOD_IDS, type EliteId } from '../data/hazards';
import { Dice } from '../dice';
import { Nav } from '../nav';
import { GIRTH } from '../things';
import { DungeonBuilder } from './builder';
import { setMachinery, type DepthsMachine } from './depths-machinery';
import { ADIT, DEPTHS_SHRINES, DEPTHS_VAULTS, FORGOTTEN_MINER, GUARD, HALL, HOARD, KING_DONG, MACHINE_PUZZLES, MINE_PUZZLES, SENTINEL, SHAFT, STAGES, TRADERS } from './depths-rooms';
import type { RoomKind } from './kinds';
import { Layout, type Placed } from './layout';
import { outline, type Side } from './shapes';
import { Site } from './site';
import type { SpecialKind } from './special';
import { Tile, type Dungeon, type EnemySpawn } from './types';

export type { DepthsMachine, DepthsMachineKind } from './depths-machinery';

export interface DepthsDungeon extends Dungeon {
  realm: 'depths';
  /** By room id: 1 the upper workings, 2 the works, 3 the deep, 0 for everything that is none of these. */
  stages: number[];
  machinery: DepthsMachine[];
}

const SOUTH = Math.PI / 2;
const ROUND: Side[] = ['n', 'e', 'w', 's'];
/** Fighting rooms that lock, besides the Forgotten Shaft and the throne room. */
const LOCKED = 3;
const ELITES = 2;
const ODD = 0.35;

export function buildDongsDepths(seed = 1): DepthsDungeon {
  for (let attempt = 0; attempt < 300; attempt++) {
    const d = assemble(new Dice((seed ^ 0x0d0e9) + attempt * 0x10001), seed);
    if (d && sound(d)) return d;
  }
  throw new Error(`No depths came of seed ${seed}`);
}

const girth = (e: EnemySpawn) => ENEMIES[e.type].radius * (e.elite ? ELITE_SIZE : 1);

/** Whether everything in it can be got to, chests and all standing. */
function sound(d: DepthsDungeon): boolean {
  const map = new CollisionMap(d);
  map.setOpenings([], d.chestSpots.map((c) => ({ x: c.x, y: c.y, r: 0.42 })));
  const { x, y } = d.playerSpawns[0];
  const steps = new Nav(map).steps(x, y);
  const reach = (px: number, py: number) => steps(px, py) >= 0;
  const stood = [...d.things, ...d.puzzles.flatMap((p) => p.ways?.flatMap((w) => w.things) ?? [])];
  const things = stood.every((t) => {
    const g = (GIRTH[t.kind] ?? 0) + 0.5;
    const by = t.kind === 'plate' ? [[0, 0]] : t.kind === 'block' ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : [[0, g], [0, -g], [g, 0], [-g, 0]];
    return by.some(([dx, dy]) => reach(t.x + dx, t.y + dy));
  });
  return (
    things &&
    d.enemySpawns.every((e) => reach(e.x, e.y) && map.isFree(e.x, e.y, girth(e))) &&
    d.chestSpots.every((c) => reach(c.x, c.y + 0.95)) &&
    new Set(d.machinery.map((m) => m.kind)).size === 4
  );
}

/** Null if the pieces did not fit together this time. */
function assemble(dice: Dice, seed: number): DepthsDungeon | null {
  const layout = new Layout(dice);
  const kinds = new Map<Placed, RoomKind>();
  const stage = new Map<Placed, number>();
  const hoards: { from: Placed; room: Placed }[] = [];

  const camp = layout.begin(outline('plain', 16, 9, dice));
  const adit = layout.attach(ADIT, { from: [camp], sides: ['n'], length: [5, 6] });
  if (!adit) return null;
  kinds.set(adit, ADIT);

  // One working at a time, each dug only from itself and the one above.
  const workings: Placed[][] = [[adit]];
  for (const [i, { take, rooms }] of STAGES.entries()) {
    const here: Placed[] = [];
    const chosen = dice.shuffled(rooms).slice(0, take);
    // The Forgotten Miner is somewhere among the works.
    if (i === 1) chosen.splice(dice.whole(1, chosen.length), 0, SHAFT);
    for (const kind of chosen) {
      const from = (here.length ? [...here, ...workings[i]] : workings[i]).filter((r) => r.doors.length < 4 && kinds.get(r) !== SHAFT);
      const room = from.length ? layout.attach(kind, { from, sides: ROUND, length: [4, 8] }) : null;
      if (!room) return null;
      kinds.set(room, kind);
      here.push(room);
      stage.set(room, i + 1);
      // A walled-up pocket off the first room of the upper workings and of the deep that has space for one.
      if (i !== 1 && hoards.length === (i ? 1 : 0)) {
        const pocket = layout.attach(HOARD, { from: [room], sides: ['n'], length: [5, 5], width: 2 });
        if (pocket) hoards.push({ from: room, room: pocket });
      }
    }
    workings.push(here);
    layout.shortcuts(here, 1);
  }
  if (hoards.length < 2) return null;
  const rooms = [...kinds.keys()];
  const den = rooms.find((r) => kinds.get(r) === SHAFT)!;

  let depth = layout.distances(camp);
  let hall: Placed | null = null;
  for (const from of [...workings[3]].sort((a, b) => depth.get(b)! - depth.get(a)!)) {
    hall = layout.attach(HALL, { from: [from], sides: ['n'], length: [6, 9], at: 11, tries: 40 });
    if (hall) break;
  }
  if (!hall) return null;

  // Off to the side, each with one way in.
  const special = new Map<Placed, SpecialKind>();
  const aside = (kind: SpecialKind, from: Placed[]): Placed | null => {
    const open = from.filter((r) => r !== den && r.doors.length < 4);
    const dig = (length: [number, number]) => layout.attach(kind, { from: open, sides: kind.sides ?? ROUND, length });
    // Further out, where there is no room close by.
    const room = open.length ? (dig([4, 7]) ?? dig([8, 16])) : null;
    if (room) special.set(room, kind);
    return room;
  };
  const fork = dice.shuffled(workings[2].filter((r) => r !== den && r.doors.length < 3)).find((from) => {
    const [had, dug] = [new Set(layout.rooms), layout.passages.length];
    if (DEPTHS_VAULTS.every((kind) => aside(kind, [from]))) return true;
    for (const r of [...special.keys()].filter((o) => !had.has(o))) special.delete(r);
    layout.undo(had, dug);
    return false;
  });
  if (!fork) return null;
  const vaults = [...special.keys()];
  const all = workings.slice(1).flat();
  const worked: Placed[] = [];
  for (const kind of [...dice.shuffled(MACHINE_PUZZLES).slice(0, 2), ...dice.shuffled(MINE_PUZZLES).slice(0, 3)]) {
    const room = aside(kind, all);
    if (!room) return null;
    worked.push(room);
  }
  if (!aside(TRADERS[0], workings[1]) || !aside(TRADERS[1], workings[3])) return null;
  if (!aside(DEPTHS_SHRINES[0], [...workings[1], ...workings[2]]) || !aside(DEPTHS_SHRINES[1], workings[3])) return null;
  depth = layout.distances(camp);
  const deep = (r: Placed) => depth.get(r)!;
  const share = (r: Placed) => Number(Math.min(1, deep(r) / deep(hall!)).toFixed(3));

  // Each working has to lie further in than the last, taken as a whole.
  const lies = [1, 2, 3].map((n) => {
    const fights = rooms.filter((r) => stage.get(r) === n && r !== den);
    return fights.reduce((sum, r) => sum + share(r), 0) / fights.length;
  });
  if (lies[0] >= lies[1] || lies[1] >= lies[2]) return null;

  // Which rooms lock, and which hold the key.
  const before = hall.doors[0].passage.a;
  const area = (r: Placed) => r.outline.floor.reduce((n, f) => n + f, 0);
  const fights = rooms.filter((r) => r !== den && r !== adit);
  const locked = dice.shuffled(fights.filter((r) => stage.get(r)! >= 2 && r !== before && area(r) >= 170)).slice(0, LOCKED);
  if (locked.length < LOCKED) return null;
  const fromDen = layout.distances(den);
  let keys: Placed[] = [];
  let bestSpread = -1;
  for (const puzzle of worked) {
    const fromPuzzle = layout.distances(puzzle);
    for (const r of fights) {
      const spread = Math.min(fromDen.get(puzzle)!, fromDen.get(r)!, fromPuzzle.get(r)!) * 2 + Math.min(deep(puzzle), deep(r)) + dice.between(0, 2);
      if (spread > bestSpread) [keys, bestSpread] = [[den, puzzle, r], spread];
    }
  }
  const elites = new Map<Placed, EliteId>();
  for (const r of dice.shuffled(fights.filter((o) => stage.get(o)! >= 2 && !locked.includes(o))).slice(0, ELITES)) elites.set(r, dice.pick(ELITE_IDS));
  const mods = new Map(fights.filter((r) => stage.get(r)! >= 2 && dice.chance(ODD)).map((r) => [r, dice.pick(MOD_IDS)]));

  const { width, height } = layout.settle({ left: 7, top: 6, right: 7, bottom: 6 });
  const b = new DungeonBuilder(width, height, seed);
  const stages: number[] = [];
  const id = new Map<Placed, number>([[camp, b.room('The Pithead Camp', camp.x0, camp.y0, camp.x1, camp.y1, Tile.Earth, undefined, { depth: 0 })]]);
  for (const [r, kind] of kinds) {
    id.set(r, b.room(kind.name, r.x0, r.y0, r.x1, r.y1, kind.floor, r.outline, { depth: share(r), ...(kind.role ? { role: kind.role } : {}), ...(mods.has(r) ? { mod: mods.get(r) } : {}) }));
    stages[id.get(r)!] = stage.get(r) ?? 0;
  }
  for (const [r, kind] of special) id.set(r, b.room(kind.name, r.x0, r.y0, r.x1, r.y1, kind.floor, r.outline, { depth: share(r), role: kind.role }));
  id.set(hall, b.room("King Dong's Throne Room", hall.x0, hall.y0, hall.x1, hall.y1, Tile.Flagstone, hall.outline, { depth: 1, role: 'hall' }));
  const walled = hoards.map((h) => h.room.doors[0].passage);
  for (const p of layout.passages) if (!walled.includes(p)) b.carve(p.x0, p.y0, p.x1, p.y1, Tile.Earth);

  dressCamp(b, camp);
  for (const [r, kind] of special) {
    const site = new Site(b, dice, r, id.get(r)!);
    if (!kind.set(site, b, dice, keys.includes(r) ? 'key' : 'prize')) return null;
    site.light(kind.hanging);
  }
  for (const [r, kind] of kinds) {
    const site = new Site(b, dice, r, id.get(r)!);
    if (r === den) {
      // He stands at the far end of his shaft; the ground about him is kept bare.
      const at = { x: Math.floor((r.x0 + r.x1 + 1) / 2) + 0.5, y: r.y0 + 4.5 };
      site.claim(at.x, at.y, 1.7);
      b.enemy(FORGOTTEN_MINER, at.x, at.y, id.get(r)!, SOUTH);
    }
    kind.dress(site);
    const chest = site.chest();
    if (!chest) return null;
    b.chest(chest.x, chest.y, id.get(r)!, keys.includes(r) ? 'key' : locked.includes(r) ? 'prize' : 'any');
    site.light(kind.hanging, kind.lamp, mods.get(r) === 'dark');
    if (r === den) continue;
    const foes = [...dice.pick(kind.foes)];
    const more = r === adit ? 0 : Math.max(0, stage.get(r)! - 1) + (locked.includes(r) ? 1 : 0);
    for (let i = 0; i < more; i++) foes.push(dice.pick(kind.more));
    foes.forEach((type, i) => site.foe(type, !locked.includes(r) ? 0 : i < foes.length / 2 ? 1 : 2, i === 0 ? elites.get(r) : undefined));
  }
  dressThrone(b, hall, id.get(hall)!);

  for (const r of [...locked, den, hall, ...vaults]) for (const door of r.doors) b.barrier('bars', door.x0, door.y0, door.x1, door.y1, id.get(r)!);
  b.fork(id.get(vaults[0])!, id.get(vaults[1])!);
  const last = hall.doors[0].passage;
  b.barrier('gate', last.x0, last.y0 + 2, last.x1, last.y0 + 2, id.get(before)!);
  setSpikes(b, dice, layout, [camp.doors[0].passage, last, ...walled]);

  for (const [i, { from, room }] of hoards.entries()) {
    const way = walled[i];
    b.barrier('cracked', way.x0, way.y1, way.x1, way.y1, id.get(from)!);
    b.secret(() => {
      const at = b.room(i ? 'The Geode Hollow' : "The Lost Shift's Cache", room.x0, room.y0, room.x1, room.y1, Tile.Earth, undefined, { depth: share(room) });
      b.carve(way.x0, way.y0, way.x1, way.y1, Tile.Earth);
      const site = new Site(b, dice, room, at);
      for (const c of [site.chest(), site.chest()]) if (c) b.chest(c.x, c.y, at, 'secret');
      site.stack('crate', 1);
      site.litter('bones', 1, 2);
      site.litter('rubble', 2, 2);
      site.light(null);
    });
  }
  const d = b.build();
  // The big ones are stood clear of the rock and the furniture.
  const map = new CollisionMap(d);
  for (const e of d.enemySpawns) {
    const body = { x: e.x, y: e.y, radius: girth(e) };
    map.pushOut(body);
    [e.x, e.y] = [body.x, body.y];
  }
  // A room that locks has to be worth locking.
  if (locked.some((r) => d.enemySpawns.filter((e) => e.roomId === id.get(r)).length < 4)) return null;
  const machinery = setMachinery(d, dice, layout.passages.filter((p) => !walled.includes(p) && p !== last && p !== camp.doors[0].passage), [...kinds].filter(([r]) => r !== den && r !== adit).map(([r]) => ({ id: id.get(r)!, room: r, stage: stage.get(r)! })));
  return { ...d, realm: 'depths', stages: d.rooms.map((r) => stages[r.id] ?? 0), machinery };
}

/** The camp at the head of the pit, where everyone starts and the trades are plied. */
function dressCamp(b: DungeonBuilder, camp: Placed): void {
  const [x, y] = [camp.x0, camp.y0];
  const door = camp.doors[0].passage;
  for (let i = 0; i < 2; i++) b.playerSpawn(x + 7.2 + i * 1.6, y + 6.4);
  for (let i = 0; i < 2; i++) b.playerSpawn(x + 6.4 + i * 3.2, y + 7.4);
  b.playerSpawn(x + 8, y + 7.4);
  b.torch(door.x0 - 1, y - 1);
  b.torch(door.x1 + 1, y - 1);
  b.prop('campfire', x + 2.6, y + 2.4);
  b.prop('bedroll', x + 1.3, y + 3.6);
  b.prop('crate', x + 1.2, y + 1);
  b.prop('rock', x + 0.7, y + 7.6);
  b.prop('rock', x + 14.8, y + 0.9, 1);
  b.prop('lantern', x + 14.2, y + 7.4);
  b.prop('rubble', x + 5.6, y + 0.8);
  // The trades of the camp, in the order of STATIONS, and someone to mind each.
  for (const [i, [dx, dy]] of [[2.2, 5.4], [11.2, 4.9], [12.9, 3], [5.4, 5.3]].entries()) b.thing('station', x + dx, y + dy, 0, i);
  for (const [i, [dx, dy]] of [[1.0, 4.9], [12.5, 5.4], [13.9, 2.4], [5.4, 4.3]].entries()) b.prop('keeper', x + dx, y + dy, i);
}

function dressThrone(b: DungeonBuilder, hall: Placed, id: number): void {
  const { x0, y0, x1, y1 } = hall;
  const cx = (x0 + x1 + 1) / 2;
  for (const dx of [-8.5, -4.5, 3.5, 7.5]) {
    b.torch(Math.floor(cx + dx), y0 - 1);
    b.hang('banner', Math.floor(cx + dx) + 1, y0 - 1);
  }
  b.prop('throne', cx, y0 + 1.4);
  b.exit(cx, y0 + 6);
  for (const side of [-1, 1]) {
    for (const dy of [5, 11]) b.prop('pillar', cx + side * 6.5, y0 + dy);
    b.prop('brazier', cx + side * 3.2, y0 + 1.6);
    b.prop('brazier', cx + side * 4.6, y1 - 0.6);
    b.prop('brazier', cx + side * 10.5, y0 + 6);
    b.prop('rubble', cx + side * 8.5, y1 - 1.5);
    b.enemy(SENTINEL, cx + side * 9, y0 + 8.5, id, side < 0 ? 0 : Math.PI);
    b.enemy(GUARD, cx + side * 9, y0 + 13, id, side < 0 ? 0 : Math.PI);
  }
  b.enemy(KING_DONG, cx, y0 + 3.6, id, SOUTH);
}

/** Old spike works in some of the passages. */
function setSpikes(b: DungeonBuilder, dice: Dice, layout: Layout, spare: object[]): void {
  for (const p of layout.passages) {
    if (spare.includes(p) || !dice.chance(0.25)) {
      if (p.axis === 'x' && p.x1 - p.x0 >= 6) b.torch(Math.floor((p.x0 + p.x1) / 2), p.y0 - 1);
      continue;
    }
    const [mx, my] = [Math.floor((p.x0 + p.x1) / 2), Math.floor((p.y0 + p.y1) / 2)];
    const phase = dice.between(0, 3);
    if (p.axis === 'x') b.spikes(mx, p.y0, mx + 1, p.y1, phase);
    else b.spikes(p.x0, my, p.x1, my + 1, phase);
  }
}
