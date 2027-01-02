/** The bosses who hold a room alone: the warlord, who reads the distance; the bonecaller, who has others do his fighting; and the Dutchman, who comes and goes in the fog. */
import { knock, setAction, stagger, walk } from './actor';
import { attackDuration, attackOf, attackPhase } from './combat';
import { CHARGE, CUT, FLING, REAP, SLAM, SWEEP, THROW, WHIRL, type EnemyDef } from './data/enemies';
import type { Room } from './dungeon/types';
import { compose, king, miner } from './depthsBosses';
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
    compose(e, def);
    return;
  }

  if (def.style === 'delver') miner({ e, target, def, ctx, hall, inside });
  else if (def.style === 'king') king({ e, target, def, ctx, hall, inside });
  else if (def.style === 'captain') captain(e, target, def, ctx, hall, inside);
  else if (def.style === 'caller') caller(e, target, def, ctx, hall, inside);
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
const OPENING_GONE_TIME = 0.95;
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
    state.shells.push({ id: state.nextId++, x: clamp(x, hall.x0 + 0.6, hall.x1 + 0.4), y: clamp(y, hall.y0 + 0.6, hall.y1 + 0.4), r: 1.25, left: total, total, body: false });
  };
  for (const p of state.players) {
    if (p.action === 'dead' || !inRoom(hall, p.x, p.y)) continue;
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
    if (e.actionTime < (e.enraged ? GONE_TIME : OPENING_GONE_TIME)) return;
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
      // The attacks already have their own punish windows; shorten the extra circling, not those windows.
      e.cooldown = rest(def, ctx) * (e.enraged ? 0.7 : 0.65);
    }
    return;
  }

  if (e.cooldown <= 0 && inside(target) && Math.abs(angleDiff(toTarget, e.facing)) < 0.55) {
    if (d - target.radius < CUTLASS_REACH) {
      const pick = nextRandom(state);
      if (pick < 0.58) begin(CUT);
      else if (pick < 0.84) begin(!e.enraged && e.move === WHIRL ? CUT : WHIRL);
      else vanish(e, ctx);
      return;
    }
    // Take a clear opening anchor opportunity now; after a throw, close in rather than throwing again.
    if (!e.enraged && e.move !== THROW && d < 8 && map.clearShot(e.x, e.y, target.x, target.y, 0.4)) return begin(THROW);
    if (e.think <= 0) {
      const pick = nextRandom(state);
      e.think = between(ctx, 0.3, 0.75);
      if (e.enraged && pick < 0.42 && d < 8 && map.clearShot(e.x, e.y, target.x, target.y, 0.4)) return begin(THROW);
      if (pick > 0.74) return vanish(e, ctx);
    }
  }

  let v: Vec = { x: 0, y: 0 };
  if (d - target.radius > CUTLASS_REACH * 0.8) v = approach(e, target, ctx);
  else if (e.cooldown > 0) v = { x: (-dy / d) * 0.45 * e.strafe, y: (dx / d) * 0.45 * e.strafe };
  if (v.x || v.y) {
    walk(e, map, v.x * def.speed, v.y * def.speed, dt, true);
    stay();
    if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  } else e.moving = false;
  e.facing = turnTowards(e.facing, toTarget, (e.enraged ? 4.2 : 5.8) * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

/** How long the bonecaller takes over a summons, how many he has about him at once, and how long he is under the floor. */
const SUMMONS = 1.1;
const COMPANY = 4;
const UNDER = 1.1;

/** The bonecaller: keeps his distance behind the dead he has raised, and goes to earth when you get to him. */
function caller(e: EnemyState, target: PlayerState, def: EnemyDef, ctx: AiContext, hall: Room, inside: Inside): void {
  const { dt, map, events, state } = ctx;
  const [dx, dy] = [target.x - e.x, target.y - e.y];
  const d = Math.hypot(dx, dy) || 1e-6;
  const to = Math.atan2(dy, dx);
  const middle = { x: (hall.x0 + hall.x1 + 1) / 2, y: (hall.y0 + hall.y1 + 1) / 2 };
  const company = state.enemies.filter((o) => o !== e && o.roomId === e.roomId && o.action !== 'dead').length;
  /** Somewhere in his hall that he can stand, as far from everyone as may be. */
  const elsewhere = (): Vec | null => {
    let best: (Vec & { gap: number }) | null = null;
    for (let i = 0; i < 24; i++) {
      const [x, y] = [between(ctx, hall.x0 + 1, hall.x1), between(ctx, hall.y0 + 1, hall.y1)];
      if (!map.isFree(x, y, e.radius) || !map.lineOfSight(x, y, middle.x, middle.y)) continue;
      const gap = Math.min(9, ...state.players.filter((p) => p.action !== 'dead').map((p) => dist(p.x, p.y, x, y)));
      if (!best || gap > best.gap) best = { x, y, gap };
    }
    return best;
  };
  const burst = (x: number, y: number, late: number) => {
    if (map.isOpen(Math.floor(x), Math.floor(y))) state.shells.push({ id: state.nextId++, x, y, r: 0.95, left: 0.75 + late, total: 0.75 + late, body: true });
  };

  if (e.action === 'vanish') {
    e.moving = false;
    if (e.actionTime < UNDER) return;
    const at = elsewhere();
    if (at) [e.x, e.y] = [at.x, at.y];
    e.facing = Math.atan2(target.y - e.y, target.x - e.x);
    surface(e, ctx);
    e.cooldown = 0.4;
    return;
  }
  if (e.action === 'call') {
    e.moving = false;
    if (e.actionTime < SUMMONS) return;
    setAction(e, 'idle');
    const wanted = Math.min(COMPANY - company, e.enraged ? 3 : 2);
    for (let i = 0, tries = 0; i < wanted && tries < 30; tries++) {
      const turn = between(ctx, 0, Math.PI * 2);
      const [x, y] = [target.x + Math.cos(turn) * between(ctx, 2.4, 4.2), target.y + Math.sin(turn) * between(ctx, 2.4, 4.2)];
      if (!inRoom(hall, x, y, 0.5) || !map.isFree(x, y, 0.3)) continue;
      ctx.raise('skeleton', x, y, e.roomId);
      i++;
    }
    return;
  }

  e.guns -= dt;
  if (!e.enraged && e.hp < e.maxHp / 2 && e.action !== 'attack') {
    e.enraged = true;
    e.poise = 0;
    e.guns = 0;
    events.push({ type: 'enraged', actorId: e.id, x: e.x, y: e.y });
  }

  if (e.action === 'attack') {
    const move = attackOf(e);
    const { phase } = attackPhase(move, e.actionTime);
    e.moving = false;
    if (move.windup - e.actionTime > 0.16) e.facing = turnTowards(e.facing, to, def.turnRate * dt);
    if (e.move === REAP) {
      whoosh(e, def, ctx);
      const pace = phase === 'windup' ? def.creep : phase === 'active' ? def.lunge : 0;
      if (pace && d > e.radius + target.radius + 0.3) map.move(e, Math.cos(e.facing) * pace * dt, Math.sin(e.facing) * pace * dt);
    } else if (phase !== 'windup' && !e.struck.length) {
      // A spread of them, with gaps to stand in.
      e.struck.push(e.id);
      const n = e.enraged ? 7 : 5;
      for (let i = 0; i < n; i++) {
        const angle = e.facing + (i - (n - 1) / 2) * 0.27;
        const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
        const from = map.clearShot(e.x, e.y, e.x + cx * 0.5, e.y + cy * 0.5) ? 0.5 : 0;
        state.bolts.push({ id: state.nextId++, kind: 'bone', heavy: false, might: 1, bounce: 0, struck: [], ownerId: e.id, fromPlayer: false, x: e.x + cx * from, y: e.y + cy * from, vx: cx * move.ranged!, vy: cy * move.ranged!, life: 1.6 });
      }
      events.push({ type: 'shot', actorId: e.id, kind: 'bone', heavy: false, x: e.x, y: e.y, dir: e.facing });
    }
    if (e.actionTime >= attackDuration(move)) {
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx) * (e.enraged ? 0.75 : 1);
      // Once he has had a swing at you he would rather be somewhere else.
      if (e.move === REAP && d < 3.5 && nextRandom(state) < 0.7) goToEarth();
    }
    return;
  }

  function goToEarth(): void {
    vanish(e, ctx);
    burst(e.x, e.y, 0);
    if (e.enraged) for (let i = 0; i < 6; i++) burst(e.x + Math.cos((i * Math.PI) / 3) * 2.1, e.y + Math.sin((i * Math.PI) / 3) * 2.1, 0.35);
  }

  const begin = (move: number) => {
    e.move = move;
    e.struck = [];
    e.moving = false;
    setAction(e, 'attack');
  };
  if (e.cooldown <= 0 && inside(target)) {
    if (e.guns <= 0 && company < 2) {
      e.guns = between(ctx, 8, 11);
      e.cooldown = 0.3;
      e.moving = false;
      setAction(e, 'call');
      return;
    }
    if (Math.abs(angleDiff(to, e.facing)) < 0.5) {
      if (d - target.radius < 1.9) return nextRandom(state) < 0.65 ? begin(REAP) : goToEarth();
      if (map.clearShot(e.x, e.y, target.x, target.y, 0.12)) return begin(FLING);
    }
  }

  let v: Vec = { x: (-dy / d) * e.strafe * 0.7, y: (dx / d) * e.strafe * 0.7 };
  if (!map.clearShot(e.x, e.y, target.x, target.y, 0.12) || d > 9) v = approach(e, target, ctx);
  else if (d < 4.6) v = { x: -dx / d + v.x * 0.6, y: -dy / d + v.y * 0.6 };
  const length = Math.hypot(v.x, v.y) || 1;
  const speed = def.speed * (e.enraged ? 1.15 : 1);
  walk(e, map, (v.x / length) * speed, (v.y / length) * speed, dt, true);
  e.x = clamp(e.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
  e.y = clamp(e.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
  if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  e.facing = turnTowards(e.facing, to, 6 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}
