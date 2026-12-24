/** Enemy behaviour. Each style shares the senses and differs in how it closes in. */
import { knock, setAction, stagger, walk } from './actor';
import type { CollisionMap } from './collision';
import { attackDuration, attackOf, attackPhase } from './combat';
import { DIFFICULTIES } from './data/difficulty';
import { CHARGE, ENEMIES, SLAM, SWEEP, type EnemyDef } from './data/enemies';
import { angleDiff, clamp, dist, nextRandom, turnTowards, type Vec } from './math';
import type { Nav } from './nav';
import type { Room } from './dungeon/types';
import type { EnemyState, PlayerState, SimEvent, WorldState } from './types';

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

/** How long it waits before its next blow. */
function rest(def: EnemyDef, ctx: AiContext): number {
  return between(ctx, def.cooldown[0], def.cooldown[1]) * DIFFICULTIES[ctx.state.difficulty].pause;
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
    // The warlord waits for guests to come in.
    const spotted = def.style !== 'boss' && d <= def.sight && ctx.map.lineOfSight(e.x, e.y, p.x, p.y);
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

/** The weapon is heard as it starts to move, not while it is being drawn back. */
function whoosh(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  const at = attackOf(e).windup - 0.08;
  if (e.actionTime >= at && e.actionTime - ctx.dt < at) ctx.events.push({ type: 'swing', actorId: e.id, weapon: def.weapon });
}

function mayEngage(e: EnemyState, targetId: number, ctx: AiContext): boolean {
  const def = ENEMIES[e.type];
  const heavy = def.style === 'heavy';
  let n = 0;
  for (const other of ctx.state.enemies) {
    if (other === e || other.action !== 'attack' || other.targetId !== targetId) continue;
    // Archers and swordsmen do not wait for one another, but two bolts at once are enough of a surprise.
    if ((ENEMIES[other.type].style === 'archer') !== (def.style === 'archer')) continue;
    // Two greatswords at once leave no answer, so the heavy ones take turns.
    if (heavy && ENEMIES[other.type].style === 'heavy') return false;
    n++;
  }
  // The rest wait their turn. Two archers at most, whatever the difficulty.
  const limit = DIFFICULTIES[ctx.state.difficulty].attackers;
  return n < (def.style === 'archer' ? Math.min(2, limit) : limit);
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
  if (def.style === 'boss') {
    holdHall(e, target, def, ctx);
    return;
  }

  const sees = ctx.map.lineOfSight(e.x, e.y, target.x, target.y);
  e.unseen = sees ? 0 : e.unseen + dt;
  if (e.unseen > 7) {
    e.targetId = null;
    e.mode = 'return';
    return;
  }

  if (def.style === 'archer') {
    shootFrom(e, target, def, ctx, d, toTarget);
    return;
  }

  if (e.action === 'attack') {
    const { phase } = attackPhase(def.attack, e.actionTime);
    e.moving = false;
    if (phase === 'windup') e.facing = turnTowards(e.facing, toTarget, def.turnRate * dt);
    whoosh(e, def, ctx);
    // Close in while winding up, then step into the blow.
    const step = phase === 'windup' ? def.creep : phase === 'active' ? def.lunge : 0;
    if (step > 0 && d > e.radius + target.radius + 0.25) {
      ctx.map.move(e, Math.cos(e.facing) * step * dt, Math.sin(e.facing) * step * dt);
    }
    if (e.actionTime >= attackDuration(def.attack)) {
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx);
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

const RANGE = { flee: 3.4, near: 5, far: 8 };

/** Keeps a room's length away, stops to aim, looses, and draws again on the move. */
function shootFrom(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext, d: number, toTarget: number): void {
  const { dt, map } = ctx;
  const { attack } = def;
  if (e.action === 'attack') {
    const { phase } = attackPhase(attack, e.actionTime);
    e.moving = false;
    // The aim settles just before the shot, so a late step to the side is enough.
    if (phase === 'windup' && attack.windup - e.actionTime > 0.14) e.facing = turnTowards(e.facing, toTarget, def.turnRate * dt);
    if (phase !== 'windup' && e.struck.length === 0) {
      e.struck.push(e.id); // loosed
      const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];
      const from = map.clearShot(e.x, e.y, e.x + cx * 0.5, e.y + cy * 0.5) ? 0.5 : 0;
      const speed = attack.ranged!;
      ctx.state.bolts.push({ id: ctx.state.nextId++, ownerId: e.id, fromPlayer: false, x: e.x + cx * from, y: e.y + cy * from, vx: cx * speed, vy: cy * speed, life: 1.4 });
      ctx.events.push({ type: 'shot', actorId: e.id, x: e.x, y: e.y, dir: e.facing });
    }
    if (e.actionTime >= attackDuration(attack)) {
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx);
    }
    return;
  }

  if (e.think <= 0) {
    e.think = between(ctx, 0.7, 1.6);
    e.strafe = nextRandom(ctx.state) < 0.5 ? -1 : 1;
  }
  const clear = map.clearShot(e.x, e.y, target.x, target.y, 0.12);
  if (clear && d < attack.reach && e.cooldown <= 0 && mayEngage(e, target.id, ctx)) {
    e.facing = turnTowards(e.facing, toTarget, 9 * dt);
    e.moving = false;
    if (Math.abs(angleDiff(toTarget, e.facing)) < 0.35) {
      setAction(e, 'attack');
      e.struck = [];
      ctx.events.push({ type: 'swing', actorId: e.id, weapon: def.weapon });
    } else setAction(e, 'idle');
    return;
  }

  const [ux, uy] = [Math.cos(toTarget), Math.sin(toTarget)];
  let v: Vec;
  let pace = 0.55;
  if (!clear || d > RANGE.far) {
    v = approach(e, target, ctx);
    pace = 1;
  } else if (d < RANGE.flee) {
    v = { x: -ux - uy * e.strafe * 0.5, y: -uy + ux * e.strafe * 0.5 };
    pace = 1;
  } else {
    const drift = d < RANGE.near ? -0.7 : 0;
    v = { x: ux * drift - uy * e.strafe, y: uy * drift + ux * e.strafe };
  }
  const length = Math.hypot(v.x, v.y) || 1;
  walk(e, map, (v.x / length) * def.speed * pace, (v.y / length) * def.speed * pace, dt);
  if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  e.facing = turnTowards(e.facing, clear ? toTarget : Math.atan2(v.y, v.x), 9 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

const ROAR = 1.15;

/** The warlord: never leaves his hall, reads the distance, and gets worse when hurt. */
function holdHall(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext): void {
  const { dt, map, events } = ctx;
  const hall = map.dungeon.rooms[e.roomId];
  // In his hall, or near enough to its door to be jabbing at him from outside.
  const inside = (p: PlayerState) => p.action !== 'dead' && (inRoom(hall, p.x, p.y, -0.4) || dist(e.x, e.y, p.x, p.y) < 3.4);
  if (!inside(target)) {
    const other = ctx.state.players.find(inside);
    if (other) {
      e.targetId = other.id;
      target = other;
    }
  }
  e.unseen = inside(target) ? 0 : e.unseen + dt;
  if (e.unseen > 5) {
    // Nobody left to fight: back to the throne, where goHome mends him.
    e.targetId = null;
    e.mode = 'return';
    e.enraged = false;
    return;
  }

  const dx = target.x - e.x;
  const dy = target.y - e.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const toTarget = Math.atan2(dy, dx);
  const stay = () => {
    e.x = clamp(e.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
    e.y = clamp(e.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
  };

  if (e.action === 'roar') {
    e.moving = false;
    if (e.actionTime >= ROAR) setAction(e, 'idle');
    return;
  }
  if (!e.enraged && e.hp < e.maxHp / 2 && e.action !== 'attack') {
    e.enraged = true;
    e.poise = 0;
    e.moving = false;
    e.cooldown = 0.2;
    setAction(e, 'roar');
    events.push({ type: 'enraged', actorId: e.id, x: e.x, y: e.y });
    for (const p of ctx.state.players) {
      if (p.action !== 'dead' && dist(e.x, e.y, p.x, p.y) < 3.4) knock(p, Math.atan2(p.y - e.y, p.x - e.x), 9);
    }
    return;
  }

  const begin = (move: number) => {
    e.move = move;
    e.struck = [];
    e.moving = false;
    e.action = 'attack'; // set directly: one blow may follow another
    e.actionTime = 0;
  };

  if (e.action === 'attack') {
    const move = attackOf(e);
    const { phase } = attackPhase(move, e.actionTime);
    e.moving = false;
    const left = move.windup - e.actionTime;
    // Slams and charges are aimed a moment before they come, so there is time to step off the line.
    if (left > (e.move === SWEEP ? 0 : 0.24)) e.facing = turnTowards(e.facing, toTarget, def.turnRate * (e.enraged ? 1.25 : 1) * dt);
    whoosh(e, def, ctx);
    const started = phase !== 'windup' && e.actionTime - dt < move.windup;
    if (e.move === SWEEP && phase !== 'recovery' && d > e.radius + target.radius + 0.3) {
      const step = phase === 'windup' ? def.creep : def.lunge;
      map.move(e, Math.cos(e.facing) * step * dt, Math.sin(e.facing) * step * dt);
      stay();
    } else if (e.move === SLAM && started) {
      events.push({ type: 'slam', actorId: e.id, x: e.x + Math.cos(e.facing) * move.ahead!, y: e.y + Math.sin(e.facing) * move.ahead! });
    } else if (e.move === CHARGE && phase === 'active') {
      const want = move.speed! * dt;
      const [x, y] = [e.x, e.y];
      map.move(e, Math.cos(e.facing) * want, Math.sin(e.facing) * want);
      stay();
      const got = Math.hypot(e.x - x, e.y - y);
      e.walked += got;
      if (got < want * 0.6) {
        // Straight into the stonework.
        events.push({ type: 'crash', actorId: e.id, x: e.x + Math.cos(e.facing) * e.radius, y: e.y + Math.sin(e.facing) * e.radius });
        stagger(e, 1.8);
        e.cooldown = 0.3;
        return;
      }
    }
    if (e.actionTime >= attackDuration(move)) {
      if (e.enraged && e.move === SWEEP && e.chain < 1 && d < 3.6 && nextRandom(ctx.state) < 0.55) {
        e.chain++;
        begin(nextRandom(ctx.state) < 0.6 ? SWEEP : SLAM);
        return;
      }
      e.chain = 0;
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx) * (e.enraged ? 0.6 : 1);
    }
    return;
  }

  const facing = Math.abs(angleDiff(toTarget, e.facing)) < 0.5;
  if (e.cooldown <= 0 && inside(target) && facing) {
    if (d - target.radius < HAMMER_REACH) {
      begin(nextRandom(ctx.state) < 0.58 ? SWEEP : SLAM);
      return;
    }
    if (e.think <= 0) {
      e.think = between(ctx, 0.35, 0.8);
      if (d > 4 && ctx.nav.clearPath(e.x, e.y, target.x, target.y, e.radius) && nextRandom(ctx.state) < (e.enraged ? 0.7 : 0.5)) {
        begin(CHARGE);
        return;
      }
    }
  }

  let speed = def.speed * (e.enraged ? 1.3 : 1);
  let v: Vec = { x: 0, y: 0 };
  if (d - target.radius > HAMMER_REACH * 0.85) v = approach(e, target, ctx);
  else if (e.cooldown > 0) {
    // Between blows he paces rather than standing on top of you.
    v = { x: -dy / d, y: dx / d };
    speed *= 0.3;
  }
  if (v.x || v.y) {
    walk(e, map, v.x * speed, v.y * speed, dt);
    stay();
  } else e.moving = false;
  e.facing = turnTowards(e.facing, toTarget, 3.4 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

/** Close enough to try a blow. */
const HAMMER_REACH = 2.1;

function goHome(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  if (def.style === 'boss' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 90 * ctx.dt);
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
