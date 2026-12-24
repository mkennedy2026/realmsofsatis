/**
 * Splits the floor into places a map can reveal one at a time: every room, and
 * every passage between rooms. A nook that opens onto one room belongs to it.
 */
import { isFloorTile, type Dungeon } from './types';

export interface Regions {
  /** Region of each tile, or -1. Rooms keep their own ids; passages come after. */
  of: Int16Array;
  count: number;
}

export function regionsOf(d: Dungeon): Regions {
  const of = new Int16Array(d.tiles.length).fill(-1);
  for (const r of d.rooms) {
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) if (isFloorTile(d.tiles[y * d.width + x])) of[y * d.width + x] = r.id;
    }
  }
  let count = d.rooms.length;
  for (let start = 0; start < of.length; start++) {
    if (of[start] !== -1 || !isFloorTile(d.tiles[start])) continue;
    const id = count++;
    const tiles = [start];
    const touches = new Set<number>();
    of[start] = id;
    for (let i = 0; i < tiles.length; i++) {
      for (const step of [1, -1, d.width, -d.width]) {
        const next = tiles[i] + step;
        if (next < 0 || next >= of.length || !isFloorTile(d.tiles[next])) continue;
        if (of[next] === -1) {
          of[next] = id;
          tiles.push(next);
        } else if (of[next] < d.rooms.length) touches.add(of[next]);
      }
    }
    if (touches.size === 1) {
      for (const t of tiles) of[t] = [...touches][0];
      count--;
    }
  }
  return { of, count };
}
