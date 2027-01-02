/**
 * The static map. The game only ever reads this structure, so a random dungeon
 * generator just has to produce one of these.
 */
import type { EliteId, ModId } from '../data/hazards';
import type { NoteId } from '../data/notes';
import type { EnemyTypeId } from '../types';

/** One metre square each. */
export const enum Tile {
  Void = 0,
  Wall = 1,
  Flagstone = 2,
  Planks = 3,
  Earth = 4,
  Forest = 5,
  /** Shallow: slows whoever wades through it, and hides the drowned. */
  Water = 6,
}

export function isFloorTile(t: Tile): boolean {
  return t === Tile.Flagstone || t === Tile.Planks || t === Tile.Earth || t === Tile.Water;
}

export type PropKind =
  | 'pillar'
  | 'barrel'
  | 'crate'
  | 'table'
  | 'bench'
  | 'sarcophagus'
  | 'bones'
  | 'rubble'
  | 'weaponrack'
  | 'brazier'
  | 'campfire'
  | 'bedroll'
  | 'throne'
  | 'banner'
  | 'chains'
  | 'pine'
  | 'deadtree'
  | 'rock'
  | 'mast'
  | 'ribs'
  | 'ropecoil'
  | 'lantern'
  | 'anchor'
  | 'cannon'
  | 'wreckage'
  | 'helm'
  | 'trader'
  /** Whoever minds one of the camp's trades: variant says which, in the order of STATIONS. */
  | 'keeper';

export interface Prop {
  kind: PropKind;
  /** Metres. */
  x: number;
  y: number;
  /** Collision circles, relative to x / y. Empty for things you can walk over. */
  solids: { dx: number; dy: number; r: number }[];
  /** Picks between art variations. */
  variant: number;
}

export interface LightSource {
  x: number;
  y: number;
  /** Height of the flame in metres. */
  h: number;
  kind: 'torch' | 'brazier' | 'campfire' | 'lantern' | 'moon';
}

export interface Room {
  id: number;
  name: string;
  /** Tile rectangle, inclusive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** What it is for, where that is not simply a fight. */
  role?: RoomRole;
  mod?: ModId;
  /** How far in it lies, from 0 where you start to 1 at the hall and beyond. Left out: as good as at the start. */
  depth?: number;
}

/** lair: a boss of its own. vault: one of two, only one of which can be had. shrine: an altar, a fountain or a thief. */
export type RoomRole = 'puzzle' | 'merchant' | 'vault' | 'shrine' | 'lair' | 'hall';

/**
 * relic: offers a power.   ware: something for sale.  altar: a power for blood.  fountain: heals, once each.
 * lamp:  burns for a while when struck.  plate: goes down under a weight.  block: can be pushed.  bell: rings when struck.
 * tablet: says in what order.  station: a trade in the camp outside.
 */
export type ThingKind =
  | 'relic' | 'ware' | 'altar' | 'fountain' | 'tablet' | 'station'
  // puzzle pieces
  | 'lamp' | 'plate' | 'block' | 'bell' | 'candle' | 'hearth' | 'mirror' | 'lens' | 'eye' | 'lever'
  | 'statue' | 'slab' | 'flag' | 'ossuary' | 'skull' | 'wisp' | 'scrap'
  | 'revival'
  // a fighting room's gathering stone in a party: held together to bring its bars down (not the revival stone)
  | 'gatherstone';

export interface ThingSpot {
  kind: ThingKind;
  x: number;
  y: number;
  roomId: number;
  mark: number;
  /** The puzzle it belongs to, if it is not simply the one in its room. */
  of?: number;
  /** A candle that is burning from the start. */
  on?: boolean;
}

export type PuzzleKind =
  | 'lamps' | 'crossed' | 'ember'
  | 'plates' | 'signs'
  | 'bells' | 'echo' | 'count'
  | 'floor' | 'steps' | 'waves'
  | 'wisp' | 'beam'
  | 'impostor' | 'pairs' | 'skulls';

export interface Grid {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  path: { x: number; y: number }[];
}

/** What differs from one difficulty to the next. */
export interface PuzzleWay {
  /** What stands in the room for it, besides what is there on every difficulty. */
  things: ThingSpot[];
  params: Partial<PuzzleParams>;
}

export interface PuzzleParams {
  /** lamps: how long each burns. ember: how long a flame lasts. floor: how long the way is shown. wisp: how long to keep company with it. waves: the time of one wave. */
  seconds: number;
  /** bells, echo: marks, in order. count: how many. impostor: which statue. */
  order: number[];
  /** floor, waves: the tiles that matter, and for floor those of them that hold. The way starts south of it and ends north. */
  grid: Grid | null;
  /** crossed: for each lamp, the others that turn with it. */
  links: number[][];
  /** wisp: the places it goes between. */
  path: { x: number; y: number }[];
  /** wisp: how near to stay, and how fast it goes. waves: how much of a wave the spikes stay up. */
  reach: number;
  pace: number;
}

/** Something to work out. Its chest stays shut until it is done, and so does nothing else. */
export interface PuzzleSpot extends PuzzleParams {
  id: number;
  roomId: number;
  kind: PuzzleKind;
  /** Where to look when it is done. */
  x: number;
  y: number;
  /** Squire's, Knight's and Lord's. Once the dungeon is furnished for one of them, this is gone. */
  ways?: [PuzzleWay, PuzzleWay, PuzzleWay];
}

export interface EnemySpawn {
  type: EnemyTypeId;
  x: number;
  y: number;
  roomId: number;
  facing: number;
  /** In a room that locks: hidden until then, and comes out with the first (1) or the second (2) half. */
  wave?: number;
  elite?: EliteId;
  /** Where it walks to and fro while it has nothing better to do. */
  beat?: { x: number; y: number }[];
}

/** Closes a passage until something opens it: a tile rectangle, inclusive. */
export interface Barrier {
  id: number;
  /** gate: needs the whole key. cracked: falls to a heavy blow. bars: stand open until their room locks. */
  kind: 'gate' | 'cracked' | 'bars';
  /** bars: the room they lock. gate: the room it is reached from. */
  roomId?: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Somewhere a chest may stand. Which kind stands where is settled anew each game. */
export interface ChestSpot {
  x: number;
  y: number;
  roomId: number;
  /**
   * key:    a piece of the key.
   * secret, prize: treasure, never a mimic.
   * power, arms: just that.
   * any:    whatever is left. If no spot is marked for the key, its pieces lie in these.
   */
  use: 'any' | 'key' | 'prize' | 'secret' | 'power' | 'arms';
}

/** Hurts anyone in it, friend or foe, on a steady beat. Tile rectangle, inclusive. */
export interface Trap {
  id: number;
  kind: 'spikes' | 'blade';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Seconds from one beat to the next, and how far into it this one starts. */
  period: number;
  phase: number;
}

/** Something written, lying where its writer left it. */
export interface NoteSpot {
  id: NoteId;
  x: number;
  y: number;
}

export interface Dungeon {
  /** Absent on original keep layouts. */
  realm?: 'depths';
  /** Building the same level from the same seed gives this same map. */
  seed: number;
  width: number;
  height: number;
  /** Row major, width * height. */
  tiles: Tile[];
  rooms: Room[];
  props: Prop[];
  lights: LightSource[];
  playerSpawns: { x: number; y: number }[];
  enemySpawns: EnemySpawn[];
  barriers: Barrier[];
  chestSpots: ChestSpot[];
  traps: Trap[];
  things: ThingSpot[];
  puzzles: PuzzleSpot[];
  /** Pairs of rooms of which only one can be had. */
  forks: [number, number][];
  notes: NoteSpot[];
  /** The way down, which opens when the boss falls. Without one, clearing the map wins. */
  exit: { x: number; y: number } | null;
  /** The tiles as they look before any secret has been found, or null if there is none. */
  veiled: Tile[] | null;
  /** Rooms nobody should be shown until their wall has come down. */
  secretRooms: number[];
}

export function tileAt(d: Dungeon, tx: number, ty: number): Tile {
  if (tx < 0 || ty < 0 || tx >= d.width || ty >= d.height) return Tile.Void;
  return d.tiles[ty * d.width + tx];
}

export function isFloor(d: Dungeon, tx: number, ty: number): boolean {
  return isFloorTile(tileAt(d, tx, ty));
}

/** Whether something stands in, or in the walls of, a secret room. */
export function inSecret(d: Dungeon, x: number, y: number): boolean {
  return d.secretRooms.some((id) => {
    const r = d.rooms[id];
    return x >= r.x0 - 1.2 && x <= r.x1 + 2.2 && y >= r.y0 - 1.2 && y <= r.y1 + 2.2;
  });
}
