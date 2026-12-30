/** Ground that foes make dangerous: cinders, cracks full of fire, rings of shock, and whatever is about to come up. */
import type { CollisionMap } from './collision';
import { attackOf, harm, hurt, untouchable } from './combat';
import { clamp, dist, type Vec } from './math';
import { friend } from './servants';
import type { EnemyState, Entity, Hazard, SimEvent, WorldState } from './types';

/** Seconds between one bite of burning ground and the next. */
const BEAT = 0.5;
/** Half the width of a ring of shock. */
export const CREST = 0.2;
/** No more of it than this at once: the oldest goes out. */
const MOST = 48;

interface Making {
  state: WorldState;
  events: SimEvent[];
}

type Spec = Pick<Hazard, 'kind' | 'x' | 'y' | 'r' | 'warn' | 'left' | 'damage'> & Partial<Pick<Hazard, 'toX' | 'toY' | 'grows'>>;

/** damage: before the foe's own might is reckoned in. */
export function spoil(e: EnemyState, spec: Spec, { state, events }: Making): Hazard {
  const h: Hazard = { toX: spec.x, toY: spec.y, grows: 0, ...spec, id: state.nextId++, by: e.id, total: spec.left, damage: spec.damage * e.might, struck: [] };
  if (state.hazards.length >= MOST) state.hazards.splice(Math.max(0, state.hazards.findIndex((o) => o.friendly)), 1);
  state.hazards.push(h);
  events.push({ type: 'ground', kind: h.kind, x: h.x, y: h.y, toX: h.toX, toY: h.toY, r: h.r });
  return h;
}

const SPREADS = 6;
/** Between the blow and the ring there is a moment, in which whoever rolled clear of the one can make ready for the other. */
const GATHERS = 0.45;
/** A ring that goes out as far as `reach`. */
export const shock = (e: EnemyState, x: number, y: number, reach: number, damage: number, ctx: Making): Hazard =>
  spoil(e, { kind: 'shock', x, y, r: 0.6, grows: SPREADS, warn: GATHERS, left: (reach - 0.6) / SPREADS, damage }, ctx);

export function earthbreak(by: number, x: number, y: number, { state, events }: Making): void {
  if (state.hazards.length >= MOST) {
    const friendly = state.hazards.findIndex((h) => h.friendly);
    if (friendly < 0) return; // a capstone must not erase a boss's attack
    state.hazards.splice(friendly, 1);
  }
  const r = 3.3;
  const grows = 8;
  const total = r / grows;
  state.hazards.push({ id: state.nextId++, kind: 'shock', friendly: true, by, x, y, toX: x, toY: y, r: 0, grows, warn: 0, left: total, total, damage: 13, struck: [] });
  events.push({ type: 'burst', kind: 'holy', x, y, r });
}

/** How long a blasting charge is in the air, how wide it goes off, and what it does. */
const CHARGE = { fuse: 1.1, r: 1.3, damage: 17 };
/** How far a furnace throws its fire, and a sentinel its shock. */
const VENTS = 6;
const RINGS = { reach: 3.2, damage: 10 };

/** As far along a heading as there is open floor, up to `far`. */
export function along(map: CollisionMap, x: number, y: number, dir: number, far: number, pillars = false): Vec {
  let [toX, toY] = [x, y];
  for (let s = 0.25; s <= far; s += 0.25) {
    const [nx, ny] = [x + Math.cos(dir) * s, y + Math.sin(dir) * s];
    if (!map.isOpen(Math.floor(nx), Math.floor(ny)) || (pillars && !map.clearShot(x, y, nx, ny))) break;
    [toX, toY] = [nx, ny];
  }
  return { x: toX, y: toY };
}

/** Leaves whatever this blow leaves on the ground. mark: where the one it was meant for will be. */
export function leaveGround(e: EnemyState, mark: Vec, ctx: Making & { map: CollisionMap }): void {
  const { leaves, ahead = 0 } = attackOf(e);
  const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];
  if (leaves === 'charge') {
    const { fuse, r, damage } = CHARGE;
    ctx.state.shells.push({ id: ctx.state.nextId++, x: mark.x, y: mark.y, r, left: fuse, total: fuse, body: false, damage });
  }
  if (leaves === 'vent') {
    const to = along(ctx.map, e.x, e.y, e.facing, VENTS, true);
    spoil(e, { kind: 'fissure', x: e.x + cx * 0.4, y: e.y + cy * 0.4, toX: to.x, toY: to.y, r: 0.55, warn: 0.4, left: 1.6, damage: 9 }, ctx);
  }
  if (leaves === 'shock') {
    const [x, y] = [e.x + cx * ahead, e.y + cy * ahead];
    ctx.events.push({ type: 'slam', actorId: e.id, x, y });
    shock(e, x, y, RINGS.reach, RINGS.damage, ctx);
  }
  if (leaves === 'cinders') spoil(e, { kind: 'cinders', x: e.x, y: e.y, r: 0.95, warn: 0.35, left: 2.8, damage: 5 }, ctx);
}

function met(h: Hazard, a: Entity, map: CollisionMap): boolean {
  if (h.kind === 'shock') return Math.abs(dist(h.x, h.y, a.x, a.y) - h.r) <= a.radius + CREST && map.clearShot(h.x, h.y, a.x, a.y);
  const [dx, dy] = [h.toX - h.x, h.toY - h.y];
  const k = clamp(((a.x - h.x) * dx + (a.y - h.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return dist(h.x + dx * k, h.y + dy * k, a.x, a.y) - a.radius * 0.5 <= h.r && (h.kind !== 'fissure' || map.clearShot(h.x + dx * k, h.y + dy * k, a.x, a.y));
}

/** Runs once a tick, after everyone has moved. */
export function runGround(state: WorldState, map: CollisionMap, living: Entity[], events: SimEvent[], dt: number): void {
  state.hazards = state.hazards.filter((h) => {
    if (h.friendly) {
      const previous = h.r;
      h.r += h.grows * Math.min(h.left, dt);
      h.left -= dt;
      for (const a of living) {
        if (a.kind !== 'enemy' || friend(a) || a.action === 'dead' || untouchable(a) || h.struck.includes(a.id)) continue;
        const gap = dist(h.x, h.y, a.x, a.y);
        if (gap + a.radius + CREST < previous || gap - a.radius - CREST > h.r || !map.lineOfSight(h.x, h.y, a.x, a.y)) continue;
        h.struck.push(a.id);
        harm(a, h.damage, h.by, 'holy', events, Math.atan2(a.y - h.y, a.x - h.x));
      }
      return h.left > 0;
    }
    if (h.warn > 0) {
      h.warn = Math.max(0, h.warn - dt);
      if (h.warn > 0) return true;
      events.push({ type: 'erupted', kind: h.kind, x: h.x, y: h.y, toX: h.toX, toY: h.toY, r: h.r });
    } else {
      const burns = h.kind === 'cinders' || h.kind === 'fissure';
      if (burns && Math.floor(h.left / BEAT) !== Math.floor((h.left - dt) / BEAT)) h.struck = [];
      h.left -= dt;
      h.r += h.grows * dt;
      if (h.left <= 0) return false;
    }
    for (const a of living) {
      if (!friend(a) || a.action === 'dead' || h.struck.includes(a.id) || untouchable(a) || !met(h, a, map)) continue;
      h.struck.push(a.id);
      const push = h.kind === 'shock' ? 6 : h.kind === 'tremor' ? 9 : 0;
      hurt(a, h.damage, Math.atan2(a.y - h.y, a.x - h.x), push, events);
    }
    return h.left > 0;
  });
}
