/**
 * The two valves in King Dong's hall. In his last stage his core is alight and hardly anything gets through to him: he
 * has to be brought to one of them, and drenched. A valve is a lever that belongs to no puzzle. `on` is thrown and
 * empty; `left` is how many seconds until it has filled again.
 */
import { stagger } from './actor';
import type { CollisionMap } from './collision';
import { ENEMIES } from './data/enemies';
import { dist, type Vec } from './math';
import { thing } from './things';
import type { EnemyState, PlayerState, SimEvent, Thing, WorldState } from './types';

/** How near he must be, how long he then stands open, and how long a valve takes to fill. */
const DRENCH = 6;
export const EXPOSED = 7;
const FILLS = 10;
/** Room left round a valve, and between it and whatever else stands in the hall. */
const CLEAR = 0.95;
const APART = 1.8;

export const isValve = (t: Thing): boolean => t.kind === 'lever' && t.of < 0;

const molten = (state: WorldState, t: Thing): EnemyState | undefined => state.enemies.find((e) => e.roomId === t.roomId && e.molten && e.action !== 'dead' && !e.special?.airborne);

/** Whether there is anything to be done with it: it has filled, and there is something to quench. */
export const valveReady = (t: Thing, state: WorldState): boolean => !t.on && molten(state, t) !== undefined;

/** Puts one to either side of the hall, wherever there is room nearest to the middle of the wall. */
export function placeValves(map: CollisionMap, state: WorldState): void {
  const { rooms, chestSpots, barriers, exit } = map.dungeon;
  for (const king of state.enemies.filter((e) => ENEMIES[e.type].style === 'king')) {
    const { x0, y0, x1, y1 } = rooms[king.roomId];
    const mid = { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 };
    const doors = barriers.filter((b) => b.kind === 'bars').map((b) => ({ x: (b.x0 + b.x1 + 1) / 2, y: (b.y0 + b.y1 + 1) / 2 }));
    const standing: Vec[] = [...state.enemies, ...state.things, ...chestSpots, ...doors, ...(exit ? [exit] : [])];
    for (const side of [0, 1]) {
      const want = { x: side ? x1 - 0.5 : x0 + 1.5, y: mid.y };
      let best: (Vec & { off: number }) | null = null;
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const [x, y] = [tx + 0.5, ty + 0.5];
          const off = dist(x, y, want.x, want.y);
          if (side ? x < mid.x + 3 : x > mid.x - 3) continue;
          if ((best && off >= best.off) || map.inWater(x, y) || !map.isFree(x, y, CLEAR) || !map.lineOfSight(x, y, mid.x, mid.y)) continue;
          if (standing.every((o) => dist(x, y, o.x, o.y) > APART)) best = { x, y, off };
        }
      }
      if (best) state.things.push(thing(state, 'lever', best.x, best.y, king.roomId, side));
    }
  }
}

export function pullValve(t: Thing, p: PlayerState, state: WorldState, events: SimEvent[]): void {
  const king = molten(state, t);
  if (t.on || !king) return;
  t.on = true;
  t.left = FILLS;
  const hit = dist(t.x, t.y, king.x, king.y) - king.radius <= DRENCH;
  events.push({ type: 'vented', actorId: p.id, thing: t.id, x: t.x, y: t.y, hit });
  if (!hit) return;
  king.molten = false;
  king.exposed = EXPOSED;
  king.poise = 0;
  stagger(king, EXPOSED);
}

/** They fill again by themselves. */
export function mindValves(state: WorldState, dt: number): void {
  for (const t of state.things) {
    if (!isValve(t) || !t.on) continue;
    t.left = Math.max(0, t.left - dt);
    if (t.left <= 0) t.on = false;
  }
}
