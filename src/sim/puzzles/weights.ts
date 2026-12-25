/** Plates that want a weight on each, and blocks to push onto them. */
import { updateOpenings } from '../loot';
import type { PuzzleSpot } from '../dungeon/types';
import { dist } from '../math';
import type { PuzzleState, Thing } from '../types';
import { eventOf, inside, partsOf, solve, type PuzzleContext } from './common';

/** Seconds of leaning on a block before it gives. */
const LEAN = 0.28;
const PLATE = 0.62;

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
  ctx.events.push({ type: 'shoved', ...eventOf(t) });
}

export function mindPlates(spot: PuzzleSpot, now: PuzzleState, ctx: PuzzleContext): void {
  const { state, map } = ctx;
  const people = inside(spot, ctx);
  const blocks = partsOf(spot, ctx, 'block');
  if (!now.solved) for (const b of blocks) pushBlock(b, spot, ctx);
  if (!people.length && !now.solved) {
    // Everything is back where it was for whoever tries next.
    const homes = map.dungeon.things.filter((t) => t.kind === 'block' && (t.of ?? spot.id) === spot.id && t.roomId === spot.roomId);
    blocks.forEach((b, i) => {
      if (b.x === homes[i].x && b.y === homes[i].y) return;
      b.x = homes[i].x;
      b.y = homes[i].y;
      updateOpenings(state, map);
    });
  }
  const signs = spot.kind === 'signs';
  const plates = partsOf(spot, ctx, 'plate');
  for (const t of plates) {
    const loaded = blocks.some((b) => (!signs || b.mark === t.mark) && dist(b.x, b.y, t.x, t.y) < 0.3);
    const down = now.solved || loaded || (!signs && people.some((p) => dist(p.x, p.y, t.x, t.y) < PLATE));
    if (down === t.on) continue;
    t.on = down;
    ctx.events.push({ type: down ? 'pressed' : 'released', ...eventOf(t) });
  }
  if (!now.solved && plates.every((t) => t.on)) solve(spot, now, ctx);
}
