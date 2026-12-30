import { setAction, stagger } from './actor';
import { hurt, untouchable } from './combat';
import type { Room } from './dungeon/types';
import { clamp, dist, nextRandom } from './math';
import type { AiContext } from './senses';
import type { EnemyState, KingSpecial, PlayerState } from './types';

interface Bout {
  e: EnemyState;
  target: PlayerState;
  ctx: AiContext;
  hall: Room;
  inside: (p: PlayerState) => boolean;
}

export const AVALANCHE = { windup: 0.82, active: 1.75, rest: 1.1, speed: 11, damage: 20, from: 5, stagger: 2 };

function cue({ e, ctx }: Bout, s: KingSpecial, phase: KingSpecial['phase']): void {
  s.phase = phase;
  ctx.events.push({ type: 'kingSpecial', kind: s.kind, phase, actorId: e.id, x: e.x, y: e.y });
}

function recover(b: Bout, s: KingSpecial): void {
  s.restAt = b.e.actionTime;
  b.e.moving = false;
  cue(b, s, 'rest');
}

export function beginSpecial(b: Bout): boolean {
  const { e, ctx, inside } = b;
  const far = ctx.state.players.filter(p => inside(p) && dist(e.x, e.y, p.x, p.y) >= AVALANCHE.from)
    .sort((a, z) => dist(e.x, e.y, z.x, z.y) - dist(e.x, e.y, a.x, a.y))[0];
  if (!far || e.lastSpecial === 'charge') return false;
  const facing = Math.atan2(far.y - e.y, far.x - e.x);
  e.special = { kind: 'charge', target: far.id, facing, phase: 'warn' };
  e.lastSpecial = 'charge';
  e.specialIn = 7 + 3 * nextRandom(ctx.state);
  e.facing = facing;
  e.struck = [];
  e.moving = false;
  setAction(e, 'kingSpecial');
  cue(b, e.special, 'warn');
  return true;
}

function avalanche(b: Bout, s: KingSpecial): void {
  const { e, ctx: { dt, events, map, state }, hall, inside } = b;
  const t = e.actionTime;
  const { windup, active, speed, damage } = AVALANCHE;
  if (t < windup) return;
  if (t >= windup + active) return recover(b, s);
  if (s.phase === 'warn') cue(b, s, 'active');
  const [x, y] = [e.x, e.y];
  const dx = Math.cos(s.facing) * speed * dt, dy = Math.sin(s.facing) * speed * dt;
  map.move(e, dx, dy);
  e.x = clamp(e.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
  e.y = clamp(e.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
  e.walked += dist(x, y, e.x, e.y);
  for (const p of state.players) {
    if (!inside(p) || e.struck.includes(p.id) || p.action === 'roll' || untouchable(p)) continue;
    const ax = e.x - x, ay = e.y - y;
    const k = clamp(((p.x - x) * ax + (p.y - y) * ay) / (ax * ax + ay * ay || 1), 0, 1);
    const hx = x + k * ax, hy = y + k * ay;
    if (dist(hx, hy, p.x, p.y) > e.radius + p.radius || !map.clearShot(hx, hy, p.x, p.y)) continue;
    e.struck.push(p.id);
    hurt(p, damage * e.might, Math.atan2(p.y - hy, p.x - hx), 8, events);
  }
  if (dist(x + dx, y + dy, e.x, e.y) > speed * dt * 0.26) {
    events.push({ type: 'crash', actorId: e.id, x: e.x + Math.cos(s.facing) * e.radius, y: e.y + Math.sin(s.facing) * e.radius });
    cue(b, s, 'rest');
    delete e.special;
    stagger(e, AVALANCHE.stagger);
    e.cooldown = AVALANCHE.stagger + 0.2;
  } else e.moving = true;
}

export function runSpecial(b: Bout, s: KingSpecial): void {
  const { e } = b;
  if (s.phase === 'rest') {
    if (e.actionTime >= (s.restAt ?? e.actionTime) + AVALANCHE.rest) {
      delete e.special;
      setAction(e, 'idle');
      e.cooldown = 0.25;
    }
    return;
  }
  avalanche(b, s);
}
