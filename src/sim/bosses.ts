/** The two bosses: the warlord, who reads the distance, and the Dutchman, who comes and goes in the fog. */
import { knock, setAction, stagger, walk } from './actor';
import { attackDuration, attackOf, attackPhase } from './combat';
import { CHARGE, CUT, SLAM, SWEEP, THROW, WHIRL, type EnemyDef } from './data/enemies';
import type { Room } from './dungeon/types';
import { angleDiff, clamp, dist, nextRandom, turnTowards, type Vec } from './math';
import { approach, between, inRoom, rest, surface, whoosh, type AiContext } from './senses';
import type { EnemyState, PlayerState } from './types';

const ROAR = 1.15;

/** What the bosses share: they never leave their hall, and mend when it empties. */
export function holdHall(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext): void {
  const { dt, map } = ctx;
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

  if (def.style === 'captain') captain(e, target, def, ctx, hall, inside);
  else warlord(e, target, def, ctx, hall, inside);
}

type Inside = (p: PlayerState) => boolean;

/** Reads the distance, and gets worse when hurt. */
function warlord(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext, hall: Room, inside: Inside): void {
  const { dt, map, events } = ctx;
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

/** How long the Dutchman takes to fade, and how long he is gone. */
export const FADE_TIME = 0.45;
const GONE_TIME = 1.35;
const CALL_TIME = 1.3;
/** Close enough for the cutlass. */
const CUTLASS_REACH = 2.2;

function vanish(e: EnemyState, ctx: AiContext): void {
  e.moving = false;
  setAction(e, 'vanish');
  ctx.events.push({ type: 'vanished', actorId: e.id, x: e.x, y: e.y });
}

/** The ghost ship fires: three balls walking towards each player, and five anywhere in the hall. */
function broadside(ctx: AiContext, hall: Room): void {
  const { state } = ctx;
  const drop = (x: number, y: number, late: number) => {
    const total = 1.15 + late;
    state.shells.push({ id: state.nextId++, x: clamp(x, hall.x0 + 0.6, hall.x1 + 0.4), y: clamp(y, hall.y0 + 0.6, hall.y1 + 0.4), r: 1.25, left: total, total });
  };
  for (const p of state.players) {
    if (p.action === 'dead' || dist(p.x, p.y, (hall.x0 + hall.x1) / 2, (hall.y0 + hall.y1) / 2) > 16) continue;
    drop(p.x, p.y, 0);
    drop(p.x + between(ctx, -2.4, 2.4), p.y + between(ctx, -2.4, 2.4), 0.45);
    drop(p.x + between(ctx, -2.4, 2.4), p.y + between(ctx, -2.4, 2.4), 0.9);
  }
  for (let i = 0; i < 5; i++) drop(between(ctx, hall.x0, hall.x1 + 1), between(ctx, hall.y0, hall.y1 + 1), 0.25 * i);
}

/** The Dutchman: cutlass up close, anchor further off, and gone into the fog when it suits him. */
function captain(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext, hall: Room, inside: Inside): void {
  const { dt, map, events, state } = ctx;
  const dx = target.x - e.x;
  const dy = target.y - e.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const toTarget = Math.atan2(dy, dx);
  const stay = () => {
    e.x = clamp(e.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
    e.y = clamp(e.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
  };
  const begin = (move: number) => {
    e.move = move;
    e.struck = [];
    e.moving = false;
    e.action = 'attack'; // set directly: one blow may follow another
    e.actionTime = 0;
  };

  if (e.action === 'vanish') {
    e.moving = false;
    if (e.actionTime < GONE_TIME) return;
    // Behind you if there is room there, or as near to it as he can stand.
    for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4, Math.PI]) {
      const angle = target.facing + Math.PI + turn;
      const x = target.x + Math.cos(angle) * 1.9;
      const y = target.y + Math.sin(angle) * 1.9;
      const within = x > hall.x0 + 0.7 && x < hall.x1 + 0.3 && y > hall.y0 + 0.7 && y < hall.y1 + 0.3;
      if (within && map.isFree(x, y, e.radius) && map.lineOfSight(x, y, target.x, target.y)) {
        e.x = x;
        e.y = y;
        break;
      }
    }
    e.facing = Math.atan2(target.y - e.y, target.x - e.x);
    events.push({ type: 'appear', actorId: e.id, x: e.x, y: e.y });
    e.chain = 1;
    begin(CUT);
    return;
  }
  if (e.action === 'call') {
    e.moving = false;
    if (e.actionTime >= CALL_TIME) setAction(e, 'idle');
    return;
  }

  if (e.enraged) {
    e.guns -= dt;
    if (e.guns <= 0) {
      e.guns = between(ctx, 7, 9.5);
      broadside(ctx, hall);
      events.push({ type: 'broadside', actorId: e.id });
    }
  } else if (e.hp < e.maxHp / 2 && e.action !== 'attack') {
    e.enraged = true;
    e.poise = 0;
    e.cooldown = 0.4;
    e.guns = 0.9;
    e.moving = false;
    setAction(e, 'call');
    events.push({ type: 'enraged', actorId: e.id, x: e.x, y: e.y });
    for (const mate of state.enemies) {
      if (mate.roomId !== e.roomId || mate.action !== 'sunk') continue;
      mate.targetId = target.id;
      surface(mate, ctx);
    }
    return;
  }

  if (e.action === 'attack') {
    const move = attackOf(e);
    const { phase, progress } = attackPhase(move, e.actionTime);
    e.moving = false;
    // The throw is aimed a moment before it comes, so there is time to step off the line.
    if (move.windup - e.actionTime > (e.move === THROW ? 0.2 : 0)) e.facing = turnTowards(e.facing, toTarget, def.turnRate * (e.move === CUT ? 1.4 : 1) * dt);
    whoosh(e, def, ctx);
    if (e.move === CUT && phase !== 'recovery' && d > e.radius + target.radius + 0.35) {
      const step = phase === 'windup' ? def.creep : def.lunge;
      map.move(e, Math.cos(e.facing) * step * dt, Math.sin(e.facing) * step * dt);
      stay();
    } else if (e.move === WHIRL && phase === 'active') {
      // Each time round it can catch you again.
      if (Math.floor(progress * move.turns!) !== Math.floor(Math.max(0, progress - dt / move.active) * move.turns!)) e.struck = [];
      map.move(e, (dx / d) * 1.1 * dt, (dy / d) * 1.1 * dt);
      stay();
    }
    if (e.actionTime >= attackDuration(move)) {
      const most = e.enraged ? 2 : 1;
      if (e.move === CUT && e.chain < most && d < 3.2 && nextRandom(state) < 0.6) {
        e.chain++;
        begin(CUT);
        e.actionTime = 0.1;
        return;
      }
      e.chain = 0;
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx) * (e.enraged ? 0.7 : 1);
    }
    return;
  }

  if (e.cooldown <= 0 && inside(target) && Math.abs(angleDiff(toTarget, e.facing)) < 0.55) {
    const pick = nextRandom(state);
    if (d - target.radius < CUTLASS_REACH) {
      if (pick < 0.58) begin(CUT);
      else if (pick < 0.84) begin(WHIRL);
      else vanish(e, ctx);
      return;
    }
    if (e.think <= 0) {
      e.think = between(ctx, 0.3, 0.75);
      const clear = map.clearShot(e.x, e.y, target.x, target.y, 0.4);
      if (d < 8 && clear && pick < 0.42) return begin(THROW);
      if (pick > 0.74) return vanish(e, ctx);
    }
  }

  const speed = def.speed * (e.enraged ? 1.2 : 1);
  let v: Vec = { x: 0, y: 0 };
  if (d - target.radius > CUTLASS_REACH * 0.8) v = approach(e, target, ctx);
  else if (e.cooldown > 0) v = { x: (-dy / d) * 0.45 * e.strafe, y: (dx / d) * 0.45 * e.strafe };
  if (v.x || v.y) {
    walk(e, map, v.x * speed, v.y * speed, dt, true);
    stay();
    if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  } else e.moving = false;
  e.facing = turnTowards(e.facing, toTarget, 4.2 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}
