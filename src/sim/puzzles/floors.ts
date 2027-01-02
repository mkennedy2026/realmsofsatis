/** Floors to cross: the way that was shown, every flag once over, and spikes that come in waves. */
import type { PuzzleSpot } from '../dungeon/types';
import { STRIDE } from '../dungeon/puzzles';
import { dist } from '../math';
import type { PlayerState, PuzzleState, Thing } from '../types';
import { BITE, SPIKES, bite, eventOf, inside, partsOf, solve, type PuzzleContext } from './common';

/** How near the middle of a flag a foot has to come to tread it. */
const TREAD = 0.55;
/** What a wrong step on the penance floor costs. */
const PENANCE = { page: 0, squire: 0, knight: 8, lord: 14 };

const onGrid = (spot: PuzzleSpot, p: PlayerState) => {
  const { x0, y0, x1, y1 } = spot.grid!;
  return p.x >= x0 && p.x < x1 + 1 && p.y >= y0 && p.y < y1 + 1;
};

export function mindFloor(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  const { x0, y0, x1, y1, path } = spot.grid!;
  now.left = Math.max(0, now.left - ctx.dt);
  now.rest = Math.max(0, now.rest - ctx.dt);
  if (now.solved) return;
  const people = inside(spot, ctx);
  if (!people.length) now.step = 0;
  const on = people.filter((p) => onGrid(spot, p));
  for (const p of on) {
    const [tx, ty] = [Math.floor(p.x), Math.floor(p.y)];
    if (path.some((t) => t.x === tx && t.y === ty)) continue;
    if (now.step) ctx.events.push({ type: 'misstep', puzzle: spot.id, x: tx + 0.5, y: ty + 0.5 });
    now.step = 0;
    now.left = 0;
    if (now.rest > 0) continue;
    ctx.events.push({ type: 'misstep', puzzle: spot.id, x: tx + 0.5, y: ty + 0.5 });
    bite(p, now, SPIKES, ctx);
  }
  if (!now.step && !on.length && people.some((p) => p.y >= y1 + 1 && p.y < y1 + 3 && p.x >= x0 - 1 && p.x < x1 + 2)) {
    now.step = 1;
    now.left = spot.seconds;
    ctx.events.push({ type: 'shown', puzzle: spot.id, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 });
  }
  if (now.step && people.some((p) => p.y < y0 && p.action !== 'roll')) solve(spot, now, ctx);
}

/** Puts every flag back, and nobody has trodden anything. */
function restore(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  for (const f of partsOf(spot, ctx, 'flag')) f.on = false;
  now.step = 0;
  ctx.events.push({ type: 'restored', puzzle: spot.id, x: spot.x, y: spot.y });
}

export function mindSteps(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  now.rest = Math.max(0, now.rest - ctx.dt);
  if (now.solved) return;
  const people = inside(spot, ctx);
  const flags = partsOf(spot, ctx, 'flag');
  if (!people.length) {
    if (now.step) restore(spot, now, ctx);
    return;
  }
  for (const p of people) {
    const under: Thing | undefined = flags.find((f) => dist(p.x, p.y, f.x, f.y) < TREAD);
    if (!under || under.id === now.step || now.rest > 0) continue;
    const last = flags.find((f) => f.id === now.step);
    if (under.on || (last && dist(last.x, last.y, under.x, under.y) > STRIDE * 1.2)) {
      ctx.events.push({ type: 'misstep', puzzle: spot.id, x: under.x, y: under.y });
      restore(spot, now, ctx);
      bite(p, now, PENANCE[ctx.state.difficulty], ctx);
      now.rest = BITE;
      continue;
    }
    under.on = true;
    now.step = under.id;
    ctx.events.push({ type: 'pressed', ...eventOf(under) });
    if (flags.every((f) => f.on)) return solve(spot, now, ctx);
  }
}

/** Whether the spikes of a row are up, `time` seconds in. The wave runs from the south end to the north. */
export function spikeUp(spot: PuzzleSpot, time: number, y: number): boolean {
  const phase = (((time - (spot.grid!.y1 - y) * spot.pace) / spot.seconds) % 1 + 1) % 1;
  return phase < spot.reach;
}

export function mindWaves(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved) return;
  now.left += ctx.dt;
  now.rest = Math.max(0, now.rest - ctx.dt);
  for (const p of inside(spot, ctx)) if (onGrid(spot, p) && spikeUp(spot, now.left, Math.floor(p.y))) bite(p, now, SPIKES, ctx);
}
