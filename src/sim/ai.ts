/** Enemy behaviour. Each style shares the senses and differs in how it closes in. */
import { setAction, walk } from './actor';
import type { CollisionMap } from './collision';
import { attackDuration, attackPhase } from './combat';
import { ENEMIES, type EnemyDef } from './data/enemies';
import { angleDiff, dist, nextRandom, turnTowards, type Vec } from './math';
import type { Nav } from './nav';
import type { Room } from './dungeon/types';
import type { EnemyState, PlayerState, SimEvent, WorldState } from './types';

/** How many foes may be swinging at one player at once. The rest wait their turn. */
const MAX_ATTACKERS = 2;

export interface AiContext {
  state: WorldState;
  map: CollisionMap;
  nav: Nav;
  events: SimEvent[];
  dt: number;
}

export function inRoom(room: Room, x: number, y: number, inset = 0): boolean {
  return x >= room.x0 + inset && x <= room.x1 + 1 - inset && y >= room.y0 + inset && y <= room.y1 + 1 - inset;
}

function between(ctx: AiContext, lo: number, hi: number): number {
  return lo + (hi - lo) * nextRandom(ctx.state);
}

function alert(e: EnemyState, target: PlayerState, ctx: AiContext): void {
  e.targetId = target.id;
  e.mode = 'chase';
  e.unseen = 0;
  // A moment to react, so a room does not pounce as one.
  e.think = between(ctx, 0.15, 0.6);
  e.cooldown = Math.max(e.cooldown, between(ctx, 0.2, 0.9));
  ctx.events.push({ type: 'alert', actorId: e.id });
}

function look(e: EnemyState, def: EnemyDef, ctx: AiContext): PlayerState | null {
  const room = ctx.map.dungeon.rooms[e.roomId];
  let best: PlayerState | null = null;
  let bestD = Infinity;
  for (const p of ctx.state.players) {
    if (p.action === 'dead') continue;
    const d = dist(e.x, e.y, p.x, p.y);
    if (d >= bestD) continue;
    const intruder = inRoom(room, p.x, p.y, 0.4);
    const spotted = d <= def.sight && ctx.map.lineOfSight(e.x, e.y, p.x, p.y);
    if (intruder || spotted) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/** Heads for a point, going round walls and furniture if it has to. */
function approach(e: EnemyState, goal: Vec, ctx: AiContext): Vec {
  let to = goal;
  if (!ctx.nav.clearPath(e.x, e.y, goal.x, goal.y, e.radius)) {
    to = ctx.nav.waypoint(e.x, e.y, goal.x, goal.y) ?? goal;
  }
  const d = dist(e.x, e.y, to.x, to.y);
  return d < 1e-4 ? { x: 0, y: 0 } : { x: (to.x - e.x) / d, y: (to.y - e.y) / d };
}

function mayEngage(e: EnemyState, targetId: number, ctx: AiContext): boolean {
  const heavy = ENEMIES[e.type].style === 'heavy';
  let n = 0;
  for (const other of ctx.state.enemies) {
    if (other === e || other.action !== 'attack' || other.targetId !== targetId) continue;
    // Two greatswords at once leave no answer, so the heavy ones take turns.
    if (heavy && ENEMIES[other.type].style === 'heavy') return false;
    n++;
  }
  return n < MAX_ATTACKERS;
}

export function updateEnemy(e: EnemyState, ctx: AiContext): void {
  const def = ENEMIES[e.type];
  const { dt } = ctx;
  e.actionTime += dt;
  if (e.action === 'dead') return;

  e.cooldown -= dt;
  e.think -= dt;
  e.poise = Math.max(0, e.poise - 14 * dt);

  if (e.action === 'stagger') {
    e.moving = false;
    if (e.actionTime < e.staggerFor) return;
    setAction(e, 'idle');
  }

  let target = ctx.state.players.find((p) => p.id === e.targetId && p.action !== 'dead') ?? null;
  if (!target) {
    e.targetId = null;
    const seen = look(e, def, ctx);
    if (seen) {
      alert(e, seen, ctx);
      target = seen;
      // Shout to the others nearby.
      for (const ally of ctx.state.enemies) {
        if (ally === e || ally.targetId !== null || ally.action === 'dead') continue;
        if (ally.roomId === e.roomId && dist(e.x, e.y, ally.x, ally.y) < 7) alert(ally, seen, ctx);
      }
    }
  }

  if (!target) {
    goHome(e, def, ctx);
    return;
  }

  const dx = target.x - e.x;
  const dy = target.y - e.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const toTarget = Math.atan2(dy, dx);
  const sees = ctx.map.lineOfSight(e.x, e.y, target.x, target.y);
  e.unseen = sees ? 0 : e.unseen + dt;
  if (e.unseen > 7) {
    e.targetId = null;
    e.mode = 'return';
    return;
  }

  if (e.action === 'attack') {
    const { phase } = attackPhase(def.attack, e.actionTime);
    e.moving = false;
    if (phase === 'windup') e.facing = turnTowards(e.facing, toTarget, def.turnRate * dt);
    // Close in while winding up, then step into the blow.
    const step = phase === 'windup' ? def.creep : phase === 'active' ? def.lunge : 0;
    if (step > 0 && d > e.radius + target.radius + 0.25) {
      ctx.map.move(e, Math.cos(e.facing) * step * dt, Math.sin(e.facing) * step * dt);
    }
    if (e.actionTime >= attackDuration(def.attack)) {
      setAction(e, 'idle');
      e.cooldown = between(ctx, def.cooldown[0], def.cooldown[1]);
      if (def.style === 'skirmish') {
        e.mode = 'retreat';
        e.think = between(ctx, 0.35, 0.75);
      }
    }
    return;
  }

  // Just alerted: turn to face, but do not move yet.
  if (e.mode === 'chase' && e.think > 0 && e.actionTime < 0.6 && e.walked === 0) {
    e.facing = turnTowards(e.facing, toTarget, 8 * dt);
    e.moving = false;
    return;
  }

  if (e.think <= 0) {
    e.think = between(ctx, 0.5, 1.2);
    e.strafe = nextRandom(ctx.state) < 0.5 ? -1 : 1;
    if (e.mode !== 'chase') e.mode = 'chase';
  }

  const gap = d - target.radius; // distance from my centre to their body
  const inReach = sees && gap <= def.attack.reach * (def.style === 'heavy' ? 0.92 : 0.85);
  const aimedAt = Math.abs(angleDiff(toTarget, e.facing)) < 0.6;
  const mayAttack = e.cooldown <= 0 && mayEngage(e, target.id, ctx);

  if (inReach && mayAttack && e.mode !== 'retreat') {
    e.facing = turnTowards(e.facing, toTarget, def.turnRate * dt);
    if (aimedAt) {
      setAction(e, 'attack');
      e.struck = [];
      e.moving = false;
      ctx.events.push({ type: 'swing', actorId: e.id, weapon: def.weapon });
    }
    return;
  }

  let vx = 0;
  let vy = 0;
  let speed = def.speed;
  let faceTarget = true;
  const sideX = (-dy / d) * e.strafe;
  const sideY = (dx / d) * e.strafe;

  if (e.mode === 'retreat') {
    vx = -dx / d + sideX * 0.6;
    vy = -dy / d + sideY * 0.6;
    speed *= 0.8;
  } else if (!mayAttack && sees && d < 4.5) {
    // Waiting for an opening: hold at a distance and circle.
    e.mode = 'circle';
    const hold = def.style === 'skirmish' ? 2.5 : def.style === 'heavy' ? 1.6 : 1.7;
    const radial = d > hold + 0.35 ? 1 : d < hold - 0.35 ? -1 : 0;
    const swirl = def.style === 'skirmish' ? 1 : def.style === 'heavy' ? 0.15 : 0.45;
    vx = (dx / d) * radial + sideX * swirl;
    vy = (dy / d) * radial + sideY * swirl;
    speed *= def.style === 'skirmish' ? 0.65 : 0.5;
  } else if (!inReach) {
    e.mode = 'chase';
    const dir = approach(e, target, ctx);
    vx = dir.x;
    vy = dir.y;
    faceTarget = sees && d < 4;
  }

  const length = Math.hypot(vx, vy);
  if (length > 0.01) {
    walk(e, ctx.map, (vx / length) * speed, (vy / length) * speed, dt);
    if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  } else {
    e.moving = false;
  }
  const heading = faceTarget || length <= 0.01 ? toTarget : Math.atan2(vy, vx);
  e.facing = turnTowards(e.facing, heading, (def.style === 'heavy' ? def.turnRate : 9) * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

function goHome(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  const d = dist(e.x, e.y, e.homeX, e.homeY);
  if (e.mode === 'return' && d > 0.3) {
    const dir = approach(e, { x: e.homeX, y: e.homeY }, ctx);
    walk(e, ctx.map, dir.x * def.speed * 0.6, dir.y * def.speed * 0.6, ctx.dt);
    e.facing = turnTowards(e.facing, Math.atan2(dir.y, dir.x), 6 * ctx.dt);
  } else {
    e.mode = 'idle';
    e.moving = false;
  }
  setAction(e, e.moving ? 'move' : 'idle');
}
