/**
 * Where the moving dangers of Dongs Depths stand, and their timings. Data only: the simulation
 * decides what they do, and the renderer reads. None of them shuts a way for good.
 */
import type { Dice } from '../dice';
import type { Passage, Placed } from './layout';
import { isFloorTile, type Dungeon } from './types';

export type DepthsMachineKind = 'orecart' | 'steamvent' | 'crusher' | 'lavaflow';

export interface DepthsMachine {
  id: number;
  kind: DepthsMachineKind;
  /** The room it is in, or null for a passage. */
  roomId: number | null;
  /** Tile rectangle, inclusive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Which way it runs: an ore cart travels along this. */
  axis: 'x' | 'y';
  /**
   * Seconds. With t = (time + phase) % period: it warns while t < warn, hurts while
   * warn <= t < warn + active, and is harmless for the rest.
   */
  period: number;
  phase: number;
  warn: number;
  active: number;
}

type Rect = Pick<DepthsMachine, 'x0' | 'y0' | 'x1' | 'y1'>;

const BEAT: Record<DepthsMachineKind, { period: number; warn: number; active: number }> = {
  orecart: { period: 7, warn: 1.2, active: 0.3 },
  steamvent: { period: 4.5, warn: 1, active: 1.2 },
  crusher: { period: 4.2, warn: 0.9, active: 0.3 },
  lavaflow: { period: 8, warn: 1.5, active: 3 },
};

export interface MachineRoom {
  id: number;
  room: Placed;
  stage: number;
}

/** Call once everything that stands still is in place. */
export function setMachinery(d: Dungeon, dice: Dice, passages: readonly Passage[], rooms: readonly MachineRoom[]): DepthsMachine[] {
  const out: DepthsMachine[] = [];
  const still = [
    ...d.playerSpawns, ...d.enemySpawns, ...d.things, ...d.props.filter((p) => p.solids.length),
    ...d.chestSpots, ...d.chestSpots.map((c) => ({ x: c.x, y: c.y + 0.95 })),
    ...d.puzzles.flatMap((p) => p.ways?.flatMap((w) => w.things) ?? []),
  ];
  const fits = (r: Rect) => {
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (!isFloorTile(d.tiles[y * d.width + x])) return false;
    // A tile of clearance from whatever stands still, and from other dangers.
    if (still.some((p) => p.x >= r.x0 - 0.5 && p.x < r.x1 + 1.5 && p.y >= r.y0 - 0.5 && p.y < r.y1 + 1.5)) return false;
    return ![...out, ...d.traps, ...d.barriers].some((o) => o.x0 <= r.x1 + 1 && o.x1 >= r.x0 - 1 && o.y0 <= r.y1 + 1 && o.y1 >= r.y0 - 1);
  };
  const add = (kind: DepthsMachineKind, r: Rect, axis: 'x' | 'y', roomId: number | null) => {
    const { warn, period: basePeriod, active: baseActive } = BEAT[kind];
    const travel = axis === 'x' ? r.x1 - r.x0 : r.y1 - r.y0;
    // A one-tile siding shouldn't take as long to cross as an entire haulage tunnel.
    const active = kind === 'orecart' ? baseActive + Math.max(0, travel - 1) / 5 : baseActive;
    const period = kind === 'orecart' ? Math.max(basePeriod, warn + active + 2.2) : basePeriod;
    out.push({ id: out.length, kind, roomId, ...r, axis, warn, period, active, phase: Math.round(dice.between(0, period) * 10) / 10 });
  };

  /** Up to `count` of these somewhere in rooms of the stages given. */
  const inRooms = (kind: DepthsMachineKind, stages: number[], w: number, h: number, count: number) => {
    let left = count;
    for (const { id, room, stage } of dice.shuffled(rooms)) {
      if (!left || !stages.includes(stage)) continue;
      const spots: Rect[] = [];
      for (let y = room.y0 + 1; y + h <= room.y1; y++) for (let x = room.x0 + 1; x + w <= room.x1; x++) spots.push({ x0: x, y0: y, x1: x + w - 1, y1: y + h - 1 });
      const at = dice.shuffled(spots).find(fits);
      if (!at) continue;
      add(kind, at, w >= h ? 'x' : 'y', id);
      left--;
    }
  };

  // Carts and crushers take the passages first; either falls back to a room if none will have it.
  const inPassages = (kind: 'orecart' | 'crusher', count: number) => {
    let left = count;
    for (const p of dice.shuffled(passages)) {
      if (!left) break;
      const long = p.axis === 'x' ? p.x1 - p.x0 : p.y1 - p.y0;
      if (long < 3) continue;
      const mx = Math.floor((p.x0 + p.x1) / 2);
      const my = Math.floor((p.y0 + p.y1) / 2);
      // A cart runs down the middle of the way, leaving a tile to stand in at its side; a crusher takes the whole width.
      const r: Rect =
        kind === 'crusher'
          ? p.axis === 'x' ? { x0: mx, x1: mx + 1, y0: p.y0, y1: p.y1 } : { x0: p.x0, x1: p.x1, y0: my, y1: my + 1 }
          : p.axis === 'x' ? { x0: p.x0 + 1, x1: p.x1 - 1, y0: p.y0 + 1, y1: p.y0 + 1 } : { x0: p.x0 + 1, x1: p.x0 + 1, y0: p.y0 + 1, y1: p.y1 - 1 };
      if (!fits(r)) continue;
      add(kind, r, p.axis, null);
      left--;
    }
    return count - left;
  };

  const carts = inPassages('orecart', 3);
  inRooms('orecart', [1, 2], 6, 1, 3 - carts);
  const crushers = inPassages('crusher', 3);
  inRooms('crusher', [2], 2, 2, 3 - crushers);
  inRooms('steamvent', [2], 2, 2, 4);
  inRooms('lavaflow', [3], 3, 2, 4);
  return out;
}
