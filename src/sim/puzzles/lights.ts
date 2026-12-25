/** A wandering light to keep company with, and a beam to be turned about until it finds the eye. */
import { trace } from '../beam';
import type { PuzzleSpot } from '../dungeon/types';
import type { LootContext } from '../loot';
import { dist } from '../math';
import type { PuzzleState, Thing } from '../types';
import { eventOf, inside, partsOf, solve, type PuzzleContext } from './common';

export function mindWisp(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  const [wisp] = partsOf(spot, ctx, 'wisp');
  if (!wisp || now.solved) return;
  const people = inside(spot, ctx);
  if (!people.length) {
    // Back where it began.
    now.round = now.left = 0;
    wisp.x = spot.path[0].x;
    wisp.y = spot.path[0].y;
    wisp.mark = 0;
    return;
  }
  const near = people.some((p) => dist(p.x, p.y, wisp.x, wisp.y) < spot.reach);
  if (near) {
    now.round = 1;
    now.left += ctx.dt;
    if (now.left >= spot.seconds) return solve(spot, now, ctx);
  } else now.left = Math.max(0, now.left - ctx.dt * 0.5);
  if (!now.round) return;
  const to = spot.path[(wisp.mark + 1) % spot.path.length];
  const d = dist(wisp.x, wisp.y, to.x, to.y);
  const step = spot.pace * ctx.dt;
  if (d <= step) {
    wisp.x = to.x;
    wisp.y = to.y;
    wisp.mark = (wisp.mark + 1) % spot.path.length;
  } else {
    wisp.x += ((to.x - wisp.x) / d) * step;
    wisp.y += ((to.y - wisp.y) / d) * step;
  }
}

export function strikeMirror(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext): void {
  if (now.solved) return;
  t.on = !t.on;
  ctx.events.push({ type: 'turned', ...eventOf(t) });
  if (trace(ctx.state.things.filter((o) => o.of === spot.id)).hit) solve(spot, now, ctx);
}
