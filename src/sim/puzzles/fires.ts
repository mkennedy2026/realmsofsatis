/** Lamps that burn down, lamps chalked to one another, and a flame that has to be carried. */
import type { PuzzleSpot } from '../dungeon/types';
import type { LootContext } from '../loot';
import { dist } from '../math';
import type { PuzzleState, Thing } from '../types';
import { eventOf, partsOf, solve, type PuzzleContext } from './common';

/** How near the flame has to be taken, and how near a cold lamp has to be to take it. */
const TOUCH = 2.3;

function allLit(spot: PuzzleSpot, now: PuzzleState, ctx: LootContext): void {
  if (partsOf(spot, ctx, 'lamp').every((l) => l.on)) solve(spot, now, ctx);
}

export function strikeLamp(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext, by: number): void {
  if (now.solved) return;
  if (spot.kind === 'crossed') {
    for (const lamp of partsOf(spot, ctx, 'lamp')) {
      if (lamp !== t && !spot.links[t.mark]?.includes(lamp.mark)) continue;
      lamp.on = !lamp.on;
      ctx.events.push({ type: lamp.on ? 'lit' : 'released', ...eventOf(lamp) });
    }
    return allLit(spot, now, ctx);
  }
  if (spot.kind === 'ember') {
    const p = ctx.state.players.find((o) => o.id === by);
    if (t.on || !p || now.round !== by || now.left <= 0 || dist(p.x, p.y, t.x, t.y) > TOUCH) return;
    t.on = true;
    ctx.events.push({ type: 'lit', ...eventOf(t) });
    return allLit(spot, now, ctx);
  }
  t.on = true;
  t.left = spot.seconds;
  ctx.events.push({ type: 'lit', ...eventOf(t) });
  allLit(spot, now, ctx);
}

export function strikeHearth(spot: PuzzleSpot, now: PuzzleState, t: Thing, ctx: LootContext, by: number): void {
  const p = ctx.state.players.find((o) => o.id === by);
  if (now.solved || !p || dist(p.x, p.y, t.x, t.y) > TOUCH) return;
  now.round = by;
  now.left = spot.seconds;
  ctx.events.push({ type: 'kindled', ...eventOf(t) });
}

export function mindLamps(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  if (now.solved) return;
  if (spot.kind === 'lamps') {
    for (const t of partsOf(spot, ctx, 'lamp')) {
      if (!t.on) continue;
      t.left -= ctx.dt;
      if (t.left > 0) continue;
      t.on = false;
      t.left = 0;
      ctx.events.push({ type: 'released', ...eventOf(t) });
    }
  } else if (spot.kind === 'ember' && now.round) {
    const p = ctx.state.players.find((o) => o.id === now.round);
    now.left = Math.max(0, now.left - ctx.dt);
    // Time, water and death all put it out.
    if (p && p.action !== 'dead' && now.left > 0 && !ctx.map.inWater(p.x, p.y)) return;
    now.round = 0;
    now.left = 0;
    ctx.events.push({ type: 'doused', thing: -1, mark: 0, x: p?.x ?? spot.x, y: p?.y ?? spot.y });
  }
}
