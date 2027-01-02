/** What every kind of puzzle has to hand. */
import { hurt, untouchable } from '../combat';
import type { DifficultyId } from '../data/difficulty';
import type { PuzzleSpot } from '../dungeon/types';
import type { LootContext } from '../loot';
import { inRoom } from '../senses';
import type { EnemyTypeId, PlayerState, PuzzleState, Thing } from '../types';

/** Seconds between one bite of the spikes and the next. */
export const BITE = 0.8;
export const SPIKES = 14;
/** What a harder difficulty makes of a wrong answer: none, two or three of the dead. */
export const RAISED: Record<DifficultyId, number> = { page: 1, squire: 1, knight: 2, lord: 3 };

export interface PuzzleContext extends LootContext {
  dt: number;
  /** Which way each player means to go. */
  heading: ReadonlyMap<number, { x: number; y: number }>;
  /** Raises something out of the floor. */
  raise(type: EnemyTypeId, x: number, y: number, roomId: number): void;
}

export const partsOf = (spot: PuzzleSpot, ctx: LootContext, kind: Thing['kind']): Thing[] => ctx.state.things.filter((t) => t.of === spot.id && t.kind === kind);

export const inside = (spot: PuzzleSpot, ctx: LootContext): PlayerState[] => ctx.state.players.filter((p) => p.action !== 'dead' && inRoom(ctx.map.dungeon.rooms[spot.roomId], p.x, p.y));

export const eventOf = (t: Thing) => ({ thing: t.id, mark: t.mark, x: t.x, y: t.y });

export function solve(spot: PuzzleSpot, now: PuzzleState, ctx: LootContext): void {
  now.solved = true;
  now.left = 0;
  now.rest = 0;
  ctx.events.push({ type: 'solved', puzzle: spot.id, x: spot.x, y: spot.y });
}

/** The answer was wrong, and the room takes it badly. */
export function wrong(spot: PuzzleSpot, at: { x: number; y: number }, ctx: LootContext): void {
  ctx.events.push({ type: 'undone', puzzle: spot.id, x: at.x, y: at.y });
  ctx.disturb?.(spot);
}

/** The spikes come up under someone. Not again until they have gone down. */
export function bite(p: PlayerState, now: PuzzleState, damage: number, ctx: LootContext): void {
  if (now.rest > 0 || untouchable(p)) return;
  now.rest = BITE;
  if (damage > 0) hurt(p, damage, Math.PI / 2, 5, ctx.events);
}
