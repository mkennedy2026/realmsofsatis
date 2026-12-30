import { setAction, stagger } from './actor';
import { hurt, untouchable } from './combat';
import type { Room } from './dungeon/types';
import { shock } from './ground';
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

export const MOUNTAIN = { windup: 0.58, air: 1.5, lock: 0.5, fall: 0.33, r: 1.85, ring: 4.2, damage: 21, rest: 1.15 };

export const ROOF = { windup: 0.76, interval: 0.47, fuses: [1.04, 1.16, 1.28], r: 1.17, damage: 17, rest: 1.0 };
const ROOF_SEEN = 1;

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
  const prey = inside(b.target) ? b.target : ctx.state.players.find(inside);
  const charge = far && e.lastSpecial !== 'charge' && (e.lastSpecial === 'drop' || nextRandom(ctx.state) < 0.84);
  const roof = e.stage >= 2 && e.lastSpecial !== 'roof' && (!((e.specialsSeen ?? 0) & ROOF_SEEN) || nextRandom(ctx.state) < 0.27);
  const kind = roof ? 'roof' : charge ? 'charge' : e.lastSpecial !== 'drop' ? 'drop' : null;
  const aimed = kind === 'charge' ? far : prey;
  if (!aimed || !kind) return false;
  const facing = Math.atan2(aimed.y - e.y, aimed.x - e.x);
  e.special = { kind, target: aimed.id, facing, phase: 'warn' };
  e.lastSpecial = kind;
  if (kind === 'roof') e.specialsSeen = (e.specialsSeen ?? 0) | ROOF_SEEN;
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

function mountain(b: Bout, s: KingSpecial): void {
  const { e, hall, ctx: { state, map, events, dt }, inside } = b;
  const { windup, air, lock, r, ring, damage } = MOUNTAIN;
  if (e.actionTime < windup) return;
  let shadow = state.shells.find(shell => shell.kingDrop === e.id);
  if (s.phase === 'warn') {
    s.airborne = true;
    e.kx = e.ky = 0;
    shadow = { id: state.nextId++, x: e.x, y: e.y, r, left: air + dt, total: air, body: false, kingDrop: e.id };
    state.shells.push(shadow);
    cue(b, s, 'active');
  }
  if (!shadow) { delete s.airborne; return recover(b, s); }
  if (shadow.left > lock + 1e-6) {
    const p = state.players.find(p => p.id === s.target && inside(p));
    if (p) {
      const x = clamp(p.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
      const y = clamp(p.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
      if (map.isFree(x, y, e.radius)) Object.assign(shadow, { x, y });
      else {
        // Slide the landing spot along the safe side of nearby pillars.
        const spot = { x: shadow.x, y: shadow.y, radius: e.radius };
        map.move(spot, x - spot.x, y - spot.y);
        if (spot.x >= hall.x0 + e.radius && spot.x <= hall.x1 + 1 - e.radius && spot.y >= hall.y0 + e.radius && spot.y <= hall.y1 + 1 - e.radius) Object.assign(shadow, { x: spot.x, y: spot.y });
      }
    }
  }
  if (shadow.left <= lock + 1e-6) [e.x, e.y] = [shadow.x, shadow.y];
  if (shadow.left > dt + 1e-6) return;
  delete s.airborne;
  events.push({ type: 'slam', actorId: e.id, x: e.x, y: e.y });
  const wave = shock(e, e.x, e.y, ring, 10, b.ctx);
  for (const p of state.players) {
    if (!inside(p) || untouchable(p) || dist(e.x, e.y, p.x, p.y) > r + p.radius || !map.clearShot(e.x, e.y, p.x, p.y)) continue;
    wave.struck.push(p.id);
    hurt(p, damage * e.might, Math.atan2(p.y - e.y, p.x - e.x), 7, events);
  }
  recover(b, s);
}

function fallingRoof(b: Bout, s: KingSpecial): void {
  const { e, hall, ctx: { map, state, dt } } = b;
  const { windup, interval, fuses, r, damage } = ROOF;
  for (let wave = 0; wave < fuses.length; wave++) {
    const at = windup + interval * wave;
    if (e.actionTime + 1e-8 < at || e.actionTime - dt + 1e-8 >= at) continue;
    if (wave === 0) cue(b, s, 'active');
    // Unchanging rows, with 4.2 m spacing, guarantee a walkable aisle between wave footprints.
    for (let y = hall.y0 + 2, row = 0; y < hall.y1; y += 4.2, row++) {
      for (let x = hall.x0 + 3, col = 0; x < hall.x1; x += 4, col++) {
        if ((row + Math.floor(col / 2)) % fuses.length !== wave || !map.isFree(x, y, 0.35)) continue;
        state.shells.push({ id: state.nextId++, x, y, r, left: fuses[wave] + dt, total: fuses[wave], body: false, damage: damage * e.might, kingRock: e.id });
      }
    }
  }
  if (e.actionTime >= windup + interval * 2 + fuses[2]) recover(b, s);
}

export function runSpecial(b: Bout, s: KingSpecial): void {
  const { e } = b;
  if (s.phase === 'rest') {
    if (e.actionTime >= (s.restAt ?? e.actionTime) + (s.kind === 'drop' ? MOUNTAIN.rest : s.kind === 'roof' ? ROOF.rest : AVALANCHE.rest)) {
      delete e.special;
      setAction(e, 'idle');
      e.cooldown = 0.25;
    }
    return;
  }
  if (s.kind === 'drop') mountain(b, s);
  else if (s.kind === 'roof') fallingRoof(b, s);
  else avalanche(b, s);
}
