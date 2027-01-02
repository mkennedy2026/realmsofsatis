/** Things to be found out: the suit of armour that breathes, the stones that pair, and the bones that were strewn about. */
import type { PuzzleSpot } from '../dungeon/types';
import { updateOpenings, type LootContext } from '../loot';
import type { PlayerState, PuzzleState, Thing } from '../types';
import { eventOf, partsOf, solve, wrong, type PuzzleContext } from './common';

/** Seconds two stones that do not match are left showing, before every stone turns back. */
export const PEEK = 1.2;

export function strikeStatue(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext): void {
  if (now.solved) return;
  if (t.mark === spot.order[0]) {
    t.on = true;
    ctx.events.push({ type: 'woke', ...eventOf(t) });
    return solve(spot, now, ctx);
  }
  // A wrong one steps down off its stand, and was not asleep.
  ctx.state.things = ctx.state.things.filter((o) => o !== t);
  updateOpenings(ctx.state, ctx.map);
  ctx.events.push({ type: 'woke', ...eventOf(t) });
  ctx.raise?.((ctx.state.difficulty === 'page' || ctx.state.difficulty === 'squire') ? 'skeleton' : 'armored', t.x, t.y, spot.roomId);
  wrong(spot, t, { ...ctx, disturb: undefined });
}

export function turnSlab(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext): void {
  if (now.solved || now.rest > 0 || t.on) return;
  t.on = true;
  ctx.events.push({ type: 'turned', ...eventOf(t) });
  const first = partsOf(spot, ctx, 'slab').find((o) => o.id === now.step);
  if (!first) {
    now.step = t.id;
    return;
  }
  if (first.mark === t.mark) {
    now.step = 0;
    ctx.events.push({ type: 'seated', ...eventOf(t) });
    if (partsOf(spot, ctx, 'slab').every((o) => o.on)) solve(spot, now, ctx);
    return;
  }
  now.round = t.id;
  now.rest = PEEK;
}

export function mindPairs(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved || now.rest <= 0) return;
  now.rest = Math.max(0, now.rest - ctx.dt);
  if (now.rest > 0) return;
  // One wrong stone and they all go over, those already paired among them.
  for (const t of partsOf(spot, ctx, 'slab')) {
    if (!t.on) continue;
    t.on = false;
    ctx.events.push({ type: 'turned', ...eventOf(t) });
  }
  now.step = now.round = 0;
}

export function takeSkull(_spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext): void {
  if (now.solved) return;
  ctx.state.things = ctx.state.things.filter((o) => o !== t);
  now.round++;
  ctx.events.push({ type: 'gathered', ...eventOf(t) });
  // On Lord, whoever they belonged to objects.
  if (ctx.state.difficulty === 'lord') ctx.raise?.('skeleton', t.x, t.y, t.roomId);
}

export function laySkulls(spot: PuzzleSpot, now: PuzzleState, t: Thing, _p: PlayerState, ctx: LootContext): void {
  if (now.solved || !now.round) return;
  now.step += now.round;
  now.round = 0;
  ctx.events.push({ type: 'seated', ...eventOf(t) });
  if (now.step >= spot.order[0]) solve(spot, now, ctx);
}
