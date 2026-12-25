/**
 * Four kinds of puzzle. Each can be done alone and is quicker with friends:
 *
 * lamps:  struck, a lamp burns for a while. Have them all alight at once.
 * plates: they want a weight on each at the same moment. A block will do for one.
 * bells:  rung in the order carved on a tablet in some other room. The wrong one wakes the dead.
 * floor:  stand at the edge and the way across is shown for a moment. Anywhere else, spikes.
 */
import { hurt, untouchable } from './combat';
import type { PuzzleSpot } from './dungeon/types';
import type { LootContext } from './loot';
import { updateOpenings } from './loot';
import { angleDiff, dist } from './math';
import { inRoom } from './senses';
import { GIRTH, leaveRelic } from './things';
import type { EnemyTypeId, PlayerState, PuzzleState, Thing } from './types';

/** Seconds of leaning on a block before it gives. */
const LEAN = 0.28;
/** Seconds the way across is shown. */
export const SHOWN = 2.6;
/** Seconds between one bite of the spikes and the next. */
const BITE = 0.8;
const SPIKES = 14;
const PLATE = 0.62;

export interface PuzzleContext extends LootContext {
  dt: number;
  /** Which way each player means to go. */
  heading: ReadonlyMap<number, { x: number; y: number }>;
  /** Raises something out of the floor. */
  raise(type: EnemyTypeId, x: number, y: number, roomId: number): void;
}

const partsOf = (spot: PuzzleSpot, ctx: LootContext, kind: Thing['kind']): Thing[] => ctx.state.things.filter((t) => t.roomId === spot.roomId && t.kind === kind);

function solve(spot: PuzzleSpot, now: PuzzleState, ctx: LootContext): void {
  now.solved = true;
  now.left = 0;
  ctx.events.push({ type: 'solved', puzzle: spot.id, x: spot.x, y: spot.y });
  leaveRelic(ctx.state, spot.x, spot.y, spot.roomId, ctx.events);
}

/** Something has struck a lamp or a bell. */
export function sound(t: Thing, ctx: LootContext): void {
  const spot = ctx.map.dungeon.puzzles.find((p) => p.roomId === t.roomId);
  if (!spot) return;
  const now = ctx.state.puzzles[spot.id];
  const at = { thing: t.id, mark: t.mark, x: t.x, y: t.y };
  if (t.kind === 'lamp') {
    if (now.solved) return;
    t.on = true;
    t.left = spot.seconds;
    ctx.events.push({ type: 'lit', ...at });
    if (partsOf(spot, ctx, 'lamp').every((l) => l.on)) solve(spot, now, ctx);
    return;
  }
  ctx.events.push({ type: 'rung', ...at });
  if (now.solved || t.on) return;
  if (spot.order[now.step] === t.mark) {
    t.on = true;
    if (++now.step === spot.order.length) solve(spot, now, ctx);
    return;
  }
  now.step = 0;
  for (const b of partsOf(spot, ctx, 'bell')) b.on = false;
  ctx.events.push({ type: 'undone', puzzle: spot.id, x: t.x, y: t.y });
  ctx.disturb?.(spot);
}

/** What a swing or a shot meets: anything within `r` of a point, and inside the arc if one is given. */
export function soundNear(x: number, y: number, r: number, ctx: LootContext, arc?: { facing: number; width: number }): Thing[] {
  const met = ctx.state.things.filter((t) => {
    if (t.kind !== 'lamp' && t.kind !== 'bell') return false;
    if (dist(x, y, t.x, t.y) - GIRTH[t.kind]! > r) return false;
    return !arc || Math.abs(angleDiff(Math.atan2(t.y - y, t.x - x), arc.facing)) < arc.width / 2 + 0.3;
  });
  for (const t of met) sound(t, ctx);
  return met;
}

const inside = (spot: PuzzleSpot, ctx: LootContext): PlayerState[] => ctx.state.players.filter((p) => p.action !== 'dead' && inRoom(ctx.map.dungeon.rooms[spot.roomId], p.x, p.y));

/** Shoves a block one tile, if someone has been leaning on it and there is somewhere for it to go. */
function pushBlock(t: Thing, spot: PuzzleSpot, ctx: PuzzleContext): void {
  const [tx, ty] = [Math.floor(t.x), Math.floor(t.y)];
  let way: { x: number; y: number } | null = null;
  for (const p of inside(spot, ctx)) {
    const go = ctx.heading.get(p.id);
    if (!go || p.action === 'roll') continue;
    const [dx, dy] = [t.x - p.x, t.y - p.y];
    const along = Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    const [far, off] = along.x ? [Math.abs(dx), Math.abs(dy)] : [Math.abs(dy), Math.abs(dx)];
    if (far > 0.5 + p.radius + 0.12 || off > 0.55 || go.x * along.x + go.y * along.y < 0.6) continue;
    way = along;
  }
  if (!way) return void (t.push = 0);
  t.push += ctx.dt;
  if (t.push < LEAN) return;
  t.push = 0;
  const [nx, ny] = [tx + way.x, ty + way.y];
  const { state, map } = ctx;
  const [x, y] = [nx + 0.5, ny + 0.5];
  const room = map.dungeon.rooms[spot.roomId];
  const clear = nx >= room.x0 && nx <= room.x1 && ny >= room.y0 && ny <= room.y1 && map.isOpen(nx, ny) && map.vacant(nx, ny);
  const bodies = [...state.players, ...state.enemies].some((a) => a.action !== 'dead' && Math.abs(a.x - x) < 0.5 + a.radius && Math.abs(a.y - y) < 0.5 + a.radius);
  if (!clear || bodies) return;
  t.x = x;
  t.y = y;
  updateOpenings(state, map);
  for (const a of [...state.players, ...state.enemies]) if (a.action !== 'dead') map.pushOut(a);
  ctx.events.push({ type: 'shoved', thing: t.id, mark: t.mark, x, y });
}

function mindPlates(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  const { state, map } = ctx;
  const people = inside(spot, ctx);
  const blocks = partsOf(spot, ctx, 'block');
  if (!now.solved) for (const b of blocks) pushBlock(b, spot, ctx);
  if (!people.length && !now.solved) {
    // Everything is back where it was for whoever tries next.
    const homes = map.dungeon.things.filter((t) => t.kind === 'block' && t.roomId === spot.roomId);
    blocks.forEach((b, i) => {
      if (b.x === homes[i].x && b.y === homes[i].y) return;
      b.x = homes[i].x;
      b.y = homes[i].y;
      updateOpenings(state, map);
    });
  }
  const plates = partsOf(spot, ctx, 'plate');
  for (const t of plates) {
    const down = now.solved || people.some((p) => dist(p.x, p.y, t.x, t.y) < PLATE) || blocks.some((b) => dist(b.x, b.y, t.x, t.y) < 0.3);
    if (down === t.on) continue;
    t.on = down;
    ctx.events.push({ type: down ? 'pressed' : 'released', thing: t.id, mark: t.mark, x: t.x, y: t.y });
  }
  if (!now.solved && plates.every((t) => t.on)) solve(spot, now, ctx);
}

function mindFloor(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  const { x0, y0, x1, y1, path } = spot.grid!;
  now.left = Math.max(0, now.left - ctx.dt);
  now.rest = Math.max(0, now.rest - ctx.dt);
  if (now.solved) return;
  const people = inside(spot, ctx);
  if (!people.length) now.step = 0;
  const on = people.filter((p) => p.x >= x0 && p.x < x1 + 1 && p.y >= y0 && p.y < y1 + 1);
  for (const p of on) {
    const [tx, ty] = [Math.floor(p.x), Math.floor(p.y)];
    if (path.some((t) => t.x === tx && t.y === ty)) continue;
    if (now.step) ctx.events.push({ type: 'misstep', puzzle: spot.id, x: tx + 0.5, y: ty + 0.5 });
    now.step = 0;
    now.left = 0;
    if (now.rest > 0 || untouchable(p)) continue;
    now.rest = BITE;
    ctx.events.push({ type: 'misstep', puzzle: spot.id, x: tx + 0.5, y: ty + 0.5 });
    hurt(p, SPIKES, Math.PI / 2, 5, ctx.events);
  }
  if (!now.step && !on.length && people.some((p) => p.y >= y1 + 1 && p.y < y1 + 3 && p.x >= x0 - 1 && p.x < x1 + 2)) {
    now.step = 1;
    now.left = SHOWN;
    ctx.events.push({ type: 'shown', puzzle: spot.id, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 });
  }
  if (now.step && people.some((p) => p.y < y0 && p.action !== 'roll')) solve(spot, now, ctx);
}

export function runPuzzles(ctx: PuzzleContext): void {
  for (const spot of ctx.map.dungeon.puzzles) {
    const now = ctx.state.puzzles[spot.id];
    if (spot.kind === 'plates') mindPlates(spot, now, ctx);
    else if (spot.kind === 'floor') mindFloor(spot, now, ctx);
    else if (spot.kind === 'lamps' && !now.solved) {
      for (const t of partsOf(spot, ctx, 'lamp')) {
        if (!t.on) continue;
        t.left -= ctx.dt;
        if (t.left > 0) continue;
        t.on = false;
        t.left = 0;
        ctx.events.push({ type: 'released', thing: t.id, mark: t.mark, x: t.x, y: t.y });
      }
    }
  }
}
