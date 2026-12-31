/**
 * Sixteen kinds of puzzle, each to be done alone. They are laid out in dungeon/puzzles.ts,
 * three ways each, and played here:
 *
 * lamps   all alight at once, before the first goes out.
 * crossed all alight, when a strike turns a lamp and those chalked to it.
 * ember   cold lamps lit from a flame carried on your weapon.
 * plates  a weight on every plate at once; you may be one of them.
 * signs   every block on the plate that bears its mark.
 * bells   rung in the order carved on a tablet in another room.
 * echo    rung back as they rang themselves, a note longer each time.
 * count   one bell, struck as many times as candles burn.
 * floor   across, on the stones shown at the start.
 * steps   every flag trodden once, each next to the last.
 * waves   across moving rows of spikes, to a lever.
 * wisp    kept company with a light that will not stay still.
 * beam    mirrors turned until the light finds the eye.
 * impostor the one suit of armour that breathes.
 * pairs   stones turned over two at a time until all match; a wrong one turns them all back.
 * skulls  bones brought back to their box from other rooms.
 */
import type { PuzzleSpot } from '../dungeon/types';
import type { LootContext } from '../loot';
import { angleDiff, dist } from '../math';
import { GIRTH } from '../things';
import type { ThingKind } from '../dungeon/types';
import type { PlayerState, Thing, WorldState, PuzzleState } from '../types';
import { mindCount, mindEcho, strikeBell } from './bells';
import { inside, type PuzzleContext } from './common';
import { laySkulls, mindPairs, strikeStatue, takeSkull, turnSlab } from './finds';
import { mindFloor, mindSteps, mindWaves } from './floors';
import { mindLamps, strikeHearth, strikeLamp } from './fires';
import { mindWisp, strikeMirror } from './lights';
import { mindPlates } from './weights';

export type { PuzzleContext } from './common';
export { RAISED, SPIKES } from './common';
export { spikeUp } from './floors';

/** What a blade or a shot does something to. */
export const STRUCK: ReadonlySet<ThingKind> = new Set(['lamp', 'bell', 'mirror', 'statue', 'hearth']);
/** What is put to use rather than struck. */
export const HANDLED: ReadonlySet<ThingKind> = new Set(['lever', 'slab', 'skull', 'ossuary', 'scrap']);

/** Something has struck a piece of a puzzle. `by`: whoever it was, or -1. */
export function sound(t: Thing, ctx: LootContext, by = -1): void {
  const spot = ctx.map.dungeon.puzzles[t.of];
  if (!spot) return;
  const now = ctx.state.puzzles[spot.id];
  if (now.failed) return;
  if (t.kind === 'lamp') strikeLamp(spot, now, t, ctx, by);
  else if (t.kind === 'bell') strikeBell(spot, now, t, ctx);
  else if (t.kind === 'mirror') strikeMirror(spot, now, t, ctx);
  else if (t.kind === 'statue') strikeStatue(spot, now, t, ctx);
  else if (t.kind === 'hearth') strikeHearth(spot, now, t, ctx, by);
}

/** What a swing or a shot meets: anything within `r` of a point, and inside the arc if one is given. */
export function soundNear(x: number, y: number, r: number, ctx: LootContext, arc?: { facing: number; width: number }, by = -1): Thing[] {
  const met = ctx.state.things.filter((t) => {
    if (!STRUCK.has(t.kind)) return false;
    if (dist(x, y, t.x, t.y) - GIRTH[t.kind]! > r) return false;
    return !arc || Math.abs(angleDiff(Math.atan2(t.y - y, t.x - x), arc.facing)) < arc.width / 2 + 0.3;
  });
  for (const t of met) sound(t, ctx, by);
  return met;
}

/** Whether there is anything here to be done with it. */
export function handles(t: Thing, state: WorldState): boolean {
  const now = state.puzzles[t.of];
  if (!now) return false;
  if (t.kind === 'scrap') return true;
  if (now.solved || now.failed) return false;
  if (t.kind === 'slab') return !t.on && now.rest <= 0;
  if (t.kind === 'ossuary') return now.round > 0;
  return true;
}

export function handle(t: Thing, p: PlayerState, ctx: LootContext): void {
  const spot = ctx.map.dungeon.puzzles[t.of];
  const now = ctx.state.puzzles[t.of];
  if (!spot || !now || (now.failed && t.kind !== 'scrap')) return;
  if (t.kind === 'scrap') ctx.events.push({ type: 'scrap', actorId: p.id, puzzle: spot.id, mark: t.mark });
  else if (t.kind === 'slab') turnSlab(spot, now, t, ctx);
  else if (t.kind === 'skull') takeSkull(spot, now, t, ctx);
  else if (t.kind === 'ossuary') laySkulls(spot, now, t, p, ctx);
  else if (t.kind === 'lever' && !now.solved) {
    t.on = true;
    now.solved = true;
    now.left = 0;
    ctx.events.push({ type: 'pressed', thing: t.id, mark: t.mark, x: t.x, y: t.y }, { type: 'solved', puzzle: spot.id, x: spot.x, y: spot.y });
  }
}

/** Seconds to do a puzzle that has a prize behind it. One that holds a piece of the key may take as long as it takes. */
export const PRIZE_TIME = 60;

/**
 * Starts when someone is in the room with no foe left in it, and does not stop if they leave. The bells wait until the
 * order has been read, and the ossuary until every skull has been picked up, since those are in other rooms.
 */
function mindTime(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved || now.failed) return;
  if (now.limit === undefined) {
    const { chests, enemies } = ctx.state;
    if (!chests.some((c) => c.roomId === spot.roomId) || chests.some((c) => c.roomId === spot.roomId && c.kind === 'fragment')) return;
    if (spot.kind === 'bells' && !now.known && !now.step) return;
    if (spot.kind === 'skulls' && ctx.state.things.some((t) => t.kind === 'skull' && t.of === spot.id)) return;
    if (enemies.some((e) => e.roomId === spot.roomId && e.action !== 'dead') || !inside(spot, ctx).length) return;
    // Long-form beam routes and six-note echoes supply their own prize clock.
    now.limit = ((spot.kind === 'beam' || spot.kind === 'echo') && spot.seconds) || PRIZE_TIME;
    ctx.events.push({ type: 'timed', puzzle: spot.id });
    return;
  }
  now.limit = Math.max(0, now.limit - ctx.dt);
  if (now.limit > 0) return;
  now.failed = true;
  now.left = now.rest = 0;
  ctx.events.push({ type: 'expired', puzzle: spot.id });
}

export function runPuzzles(ctx: PuzzleContext): void {
  for (const spot of ctx.map.dungeon.puzzles) {
    const now = ctx.state.puzzles[spot.id];
    mindTime(spot, now, ctx);
    if (now.failed) continue;
    switch (spot.kind) {
      case 'plates':
      case 'signs':
        mindPlates(spot, now, ctx);
        break;
      case 'floor':
        mindFloor(spot, now, ctx);
        break;
      case 'steps':
        mindSteps(spot, now, ctx);
        break;
      case 'waves':
        mindWaves(spot, now, ctx);
        break;
      case 'lamps':
      case 'ember':
        mindLamps(spot, now, ctx);
        break;
      case 'echo':
        mindEcho(spot, now, ctx);
        break;
      case 'count':
        mindCount(spot, now, ctx);
        break;
      case 'wisp':
        mindWisp(spot, now, ctx);
        break;
      case 'pairs':
        mindPairs(spot, now, ctx);
        break;
    }
  }
}
