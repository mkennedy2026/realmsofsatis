/** What every foe's mind is given to work with, and the few things they all do the same way. */
import type { CollisionMap } from './collision';
import { setAction } from './actor';
import { attackOf } from './combat';
import { DIFFICULTIES } from './data/difficulty';
import { ENEMIES, type EnemyDef } from './data/enemies';
import type { Room } from './dungeon/types';
import { dist, nextRandom, type Vec } from './math';
import type { Nav } from './nav';
import type { EnemyState, EnemyTypeId, SimEvent, WorldState } from './types';

/** How long it takes to come out of hiding. */
export const RISE_TIME = 0.85;

export interface AiContext {
  state: WorldState;
  map: CollisionMap;
  nav: Nav;
  events: SimEvent[];
  dt: number;
  /** A raised party entrance is not a way out for foes already inside. */
  bounds?: Room;
  /** Which way each player is going, and how fast, metres per second. */
  drift: ReadonlyMap<number, Vec>;
  /** Brings one more foe up out of the ground. */
  raise(type: EnemyTypeId, x: number, y: number, roomId: number): void;
}

export function inRoom(room: Room, x: number, y: number, inset = 0): boolean {
  return x >= room.x0 + inset && x <= room.x1 + 1 - inset && y >= room.y0 + inset && y <= room.y1 + 1 - inset;
}

export function between(ctx: AiContext, lo: number, hi: number): number {
  return lo + (hi - lo) * nextRandom(ctx.state);
}

/** How long it waits before its next blow. */
export function rest(def: EnemyDef, ctx: AiContext): number {
  return between(ctx, def.cooldown[0], def.cooldown[1]) * DIFFICULTIES[ctx.state.difficulty].pause;
}

/** Heads for a point, going round walls and furniture if it has to. */
export function approach(e: EnemyState, goal: Vec, ctx: AiContext): Vec {
  let to = goal;
  if (!ctx.nav.clearPath(e.x, e.y, goal.x, goal.y, e.radius)) {
    to = ctx.nav.waypoint(e.x, e.y, goal.x, goal.y) ?? goal;
  }
  const d = dist(e.x, e.y, to.x, to.y);
  return d < 1e-4 ? { x: 0, y: 0 } : { x: (to.x - e.x) / d, y: (to.y - e.y) / d };
}

/** One of a king's guard, who stands at his post until he is called on or struck. */
export function onGuard(e: EnemyState, state: WorldState): boolean {
  if (e.mode !== 'idle' || e.grudge > 0 || e.called || e.owner !== undefined) return false;
  return state.enemies.some((o) => o !== e && o.roomId === e.roomId && ENEMIES[o.type].style === 'king' && o.action !== 'dead');
}

/** Comes out of hiding. */
export function surface(e: EnemyState, ctx: AiContext): void {
  setAction(e, 'rise');
  ctx.events.push({ type: 'rise', actorId: e.id, x: e.x, y: e.y });
}

/** The weapon is heard as it starts to move, not while it is being drawn back. */
export function whoosh(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  const at = attackOf(e).windup - 0.08;
  if (e.actionTime >= at && e.actionTime - ctx.dt < at) ctx.events.push({ type: 'swing', actorId: e.id, weapon: def.weapon });
}

export function mayEngage(e: EnemyState, targetId: number, ctx: AiContext): boolean {
  const def = ENEMIES[e.type];
  const heavy = def.style === 'heavy';
  let n = 0;
  for (const other of ctx.state.enemies) {
    if (other === e || other.action !== 'attack' || other.targetId !== targetId) continue;
    // Archers and swordsmen do not wait for one another, but two bolts at once are enough of a surprise.
    if ((ENEMIES[other.type].style === 'archer') !== (def.style === 'archer')) continue;
    // Two greatswords at once leave no answer, so the heavy ones take turns.
    if (heavy && ENEMIES[other.type].style === 'heavy') return false;
    n++;
  }
  // The rest wait their turn. Two archers at most, whatever the difficulty.
  const limit = DIFFICULTIES[ctx.state.difficulty].attackers;
  return n < (def.style === 'archer' ? Math.min(2, limit) : limit);
}
