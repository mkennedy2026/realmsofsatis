/**
 * The static map. The game only ever reads this structure, so a random dungeon
 * generator just has to produce one of these.
 */
import type { EnemyTypeId } from '../types';

/** One metre square each. */
export const enum Tile {
  Void = 0,
  Wall = 1,
  Flagstone = 2,
  Planks = 3,
  Earth = 4,
  Forest = 5,
}

export function isFloorTile(t: Tile): boolean {
  return t === Tile.Flagstone || t === Tile.Planks || t === Tile.Earth;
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
  | 'rock';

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
  kind: 'torch' | 'brazier' | 'campfire' | 'moon';
}

export interface Room {
  id: number;
  name: string;
  /** Tile rectangle, inclusive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface EnemySpawn {
  type: EnemyTypeId;
  x: number;
  y: number;
  roomId: number;
  facing: number;
}

export interface Dungeon {
  width: number;
  height: number;
  /** Row major, width * height. */
  tiles: Tile[];
  rooms: Room[];
  props: Prop[];
  lights: LightSource[];
  playerSpawns: { x: number; y: number }[];
  enemySpawns: EnemySpawn[];
}

export function tileAt(d: Dungeon, tx: number, ty: number): Tile {
  if (tx < 0 || ty < 0 || tx >= d.width || ty >= d.height) return Tile.Void;
  return d.tiles[ty * d.width + tx];
}

export function isFloor(d: Dungeon, tx: number, ty: number): boolean {
  return isFloorTile(tileAt(d, tx, ty));
}
