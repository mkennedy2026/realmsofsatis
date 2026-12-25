/** Bells: in the order written down elsewhere, in the order they have just rung themselves, or as many times as there are candles. */
import type { PuzzleSpot } from '../dungeon/types';
import type { LootContext } from '../loot';
import type { PuzzleState, Thing } from '../types';
import { eventOf, inside, partsOf, solve, wrong, type PuzzleContext } from './common';

/** echo: seconds before a tune starts, between its notes, and of nobody striking before it is played again. */
const LEAD = 1.1;
const BEAT = 0.72;
const IDLE = 9;
/** count: seconds of quiet before what has been struck is counted. */
export const QUIET = 2.5;
/** echo: how many notes the first tune has. */
const FIRST = 2;

function play(now: PuzzleState): void {
  now.left = LEAD + now.round * BEAT;
  now.step = 0;
  now.rest = 0;
}

export function strikeBell(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext): void {
  ctx.events.push({ type: 'rung', ...eventOf(t) });
  if (now.solved) return;
  if (spot.kind === 'count') {
    now.step++;
    now.left = QUIET;
    return;
  }
  if (spot.kind === 'echo') {
    // Nothing is heard over its own playing.
    if (now.left > 0 || !now.round) return;
    now.rest = 0;
    if (spot.order[now.step] !== t.mark) {
      wrong(spot, t, ctx);
      return play(now);
    }
    if (++now.step < now.round) return;
    if (now.round === spot.order.length) return solve(spot, now, ctx);
    now.round++;
    return play(now);
  }
  if (t.on) return;
  if (spot.order[now.step] === t.mark) {
    t.on = true;
    if (++now.step === spot.order.length) solve(spot, now, ctx);
    return;
  }
  now.step = 0;
  for (const b of partsOf(spot, ctx, 'bell')) b.on = false;
  wrong(spot, t, ctx);
}

export function mindEcho(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved) return;
  if (!inside(spot, ctx).length) {
    now.round = now.step = now.left = now.rest = 0;
    return;
  }
  if (!now.round) {
    now.round = Math.min(FIRST, spot.order.length);
    play(now);
  }
  if (now.left > 0) {
    const total = LEAD + now.round * BEAT;
    const was = total - now.left;
    now.left = Math.max(0, now.left - ctx.dt);
    const is = total - now.left;
    const bells = partsOf(spot, ctx, 'bell');
    for (let k = 0; k < now.round; k++) {
      const at = LEAD + k * BEAT;
      const bell = bells.find((b) => b.mark === spot.order[k]);
      if (bell && was < at && is >= at) ctx.events.push({ type: 'rung', ...eventOf(bell) });
    }
    return;
  }
  now.rest += ctx.dt;
  if (now.rest > IDLE) play(now);
}

export function mindCount(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved || !now.step) return;
  now.left = Math.max(0, now.left - ctx.dt);
  if (now.left > 0) return;
  const right = now.step === spot.order[0];
  now.step = 0;
  if (right) solve(spot, now, ctx);
  else wrong(spot, spot, ctx);
}
