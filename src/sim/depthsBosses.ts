/** The two who rule Dongs Depths: the Forgotten Miner, who comes up under your feet, and King Dong, who has to be broken open. */
import { knock, setAction, stagger, walk } from './actor';
import { attackDuration, attackOf, attackPhase } from './combat';
import { DRILL, PICK, POUND, RIFT, SWING, type EnemyDef } from './data/enemies';
import type { Room } from './dungeon/types';
import { along, shock, spoil } from './ground';
import { beginSpecial, runSpecial } from './kingSpecials';
import { angleDiff, clamp, dist, nextRandom, turnTowards, type Vec } from './math';
import { approach, between, onGuard, rest, whoosh, type AiContext } from './senses';
import type { EnemyState, PlayerState } from './types';

type Inside = (p: PlayerState) => boolean;

/** One of them, and what he can see of the one he is after. */
interface Bout {
  e: EnemyState;
  target: PlayerState;
  def: EnemyDef;
  ctx: AiContext;
  hall: Room;
  inside: Inside;
}

function keepIn({ e, hall }: Bout): void {
  e.x = clamp(e.x, hall.x0 + e.radius, hall.x1 + 1 - e.radius);
  e.y = clamp(e.y, hall.y0 + e.radius, hall.y1 + 1 - e.radius);
}

function begin(e: EnemyState, move: number): void {
  e.move = move;
  e.struck = [];
  e.moving = false;
  e.action = 'attack'; // set directly: one blow may follow another
  e.actionTime = 0;
}

/** Whether this tick is the first of the blow itself. */
const landing = (e: EnemyState, windup: number, dt: number): boolean => e.actionTime >= windup && e.actionTime - dt < windup;

/** Any one of those in the room, so that no one of a party has it all to himself. */
function anyone({ ctx, inside, target }: Bout): PlayerState {
  const here = ctx.state.players.filter(inside);
  return here.length ? here[Math.floor(nextRandom(ctx.state) * here.length)] : target;
}

/** Comes up to within `reach`, and paces there until he is ready. */
function stalk(b: Bout, reach: number, speed: number): void {
  const { e, target, ctx } = b;
  const [dx, dy] = [target.x - e.x, target.y - e.y];
  const d = Math.hypot(dx, dy) || 1e-6;
  let v: Vec = { x: 0, y: 0 };
  if (d - target.radius > reach * 0.85) v = approach(e, target, ctx);
  else if (e.cooldown > 0) v = { x: (-dy / d) * 0.35 * e.strafe, y: (dx / d) * 0.35 * e.strafe };
  if (v.x || v.y) {
    walk(e, ctx.map, v.x * speed, v.y * speed, ctx.dt);
    keepIn(b);
    if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  } else e.moving = false;
  e.facing = turnTowards(e.facing, Math.atan2(dy, dx), 3.6 * ctx.dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

/** How long the miner is on his way under the floor, and how long it shakes before he is through it. */
const TUNNEL = 1.1;
const SHAKES = 0.8;
const ERUPTS = { r: 1.7, damage: 28 };
/** Seconds he is stuck with his drill in a wall. */
const STUCK = 2.2;
/** How fast he can bend the drill after someone, radians per second. */
const BENDS = 0.9;
const PICK_REACH = 1.9;
const DRILL_FROM = 3.2;

function goUnder({ e, ctx }: Bout): void {
  e.moving = false;
  setAction(e, 'vanish');
  ctx.events.push({ type: 'vanished', actorId: e.id, x: e.x, y: e.y });
}

/** Rock from the roof: one on each of them, and a few anywhere near. */
function cavein({ e, ctx, hall, inside }: Bout): void {
  const drop = (x: number, y: number, left: number) =>
    ctx.state.shells.push({ id: ctx.state.nextId++, x: clamp(x, hall.x0 + 0.6, hall.x1 + 0.4), y: clamp(y, hall.y0 + 0.6, hall.y1 + 0.4), r: 1.15, left, total: left, body: false, damage: 20 });
  for (const p of ctx.state.players) if (inside(p)) drop(p.x, p.y, 1.1);
  for (let i = 0; i < 4; i++) drop(e.x + between(ctx, -6, 6), e.y + between(ctx, -5, 5), 1.25 + 0.2 * i);
}

export function miner(b: Bout): void {
  const { e, target, def, ctx, hall, inside } = b;
  const { dt, map, events, state } = ctx;
  if (e.action === 'vanish') {
    e.moving = false;
    if (landing(e, TUNNEL, dt)) {
      const prey = anyone(b);
      const spots = [0, 0.7, 1.3].flatMap((far) => [0, 1.6, 3.1, 4.7].map((turn) => ({ x: prey.x + Math.cos(turn) * far, y: prey.y + Math.sin(turn) * far })));
      const at = spots.find(({ x, y }) => x > hall.x0 + e.radius && x < hall.x1 + 1 - e.radius && y > hall.y0 + e.radius && y < hall.y1 + 1 - e.radius && map.isFree(x, y, e.radius));
      if (at) [e.x, e.y] = [at.x, at.y];
      e.targetId = prey.id;
      spoil(e, { kind: 'tremor', x: e.x, y: e.y, r: ERUPTS.r, warn: SHAKES, left: 0, damage: ERUPTS.damage }, ctx);
    }
    if (e.actionTime < TUNNEL + SHAKES) return;
    events.push({ type: 'appear', actorId: e.id, x: e.x, y: e.y });
    e.facing = Math.atan2(target.y - e.y, target.x - e.x);
    setAction(e, 'idle');
    e.cooldown = 0.7;
    // In a rage he may go straight back down for another of them.
    if (e.enraged && e.chain < 1 && nextRandom(state) < 0.6) {
      e.chain++;
      goUnder(b);
    } else e.chain = 0;
    return;
  }
  if (!e.enraged && e.hp < e.maxHp / 2 && e.action !== 'attack') {
    e.enraged = true;
    e.poise = 0;
    events.push({ type: 'enraged', actorId: e.id, x: e.x, y: e.y });
    return goUnder(b);
  }

  const d = dist(e.x, e.y, target.x, target.y);
  const to = Math.atan2(target.y - e.y, target.x - e.x);
  if (e.action === 'attack') {
    const move = attackOf(e);
    const { phase } = attackPhase(move, e.actionTime);
    e.moving = false;
    if (move.windup - e.actionTime > (e.move === DRILL ? 0.2 : 0)) e.facing = turnTowards(e.facing, to, def.turnRate * dt);
    whoosh(e, def, ctx);
    if (e.move === PICK && phase !== 'recovery' && d > e.radius + target.radius + 0.3) {
      const pace = phase === 'windup' ? def.creep : def.lunge;
      map.move(e, Math.cos(e.facing) * pace * dt, Math.sin(e.facing) * pace * dt);
      keepIn(b);
    } else if (e.move === DRILL && phase === 'active') {
      // Once past someone he does not turn about for them.
      if (Math.abs(angleDiff(to, e.facing)) < 1) e.facing = turnTowards(e.facing, to, BENDS * dt);
      const want = move.speed! * dt;
      const [x, y] = [e.x, e.y];
      map.move(e, Math.cos(e.facing) * want, Math.sin(e.facing) * want);
      keepIn(b);
      const got = Math.hypot(e.x - x, e.y - y);
      e.walked += got;
      if (got < want * 0.6) {
        events.push({ type: 'crash', actorId: e.id, x: e.x + Math.cos(e.facing) * e.radius, y: e.y + Math.sin(e.facing) * e.radius });
        if (e.enraged) cavein(b);
        stagger(e, STUCK);
        e.cooldown = 0.4;
        return;
      }
    }
    if (e.actionTime >= attackDuration(move)) {
      setAction(e, 'idle');
      e.cooldown = rest(def, ctx) * (e.enraged ? 0.7 : 1);
    }
    return;
  }

  if (e.cooldown <= 0 && inside(target) && Math.abs(angleDiff(to, e.facing)) < 0.5) {
    const pick = nextRandom(state);
    /** Runs at somebody with room to run at them: not always the one in front of him, so that nobody is safe at the back. */
    const drill = (): boolean => {
      const far = anyone(b);
      if (dist(e.x, e.y, far.x, far.y) < DRILL_FROM || !ctx.nav.clearPath(e.x, e.y, far.x, far.y, e.radius)) return false;
      e.targetId = far.id;
      begin(e, DRILL);
      return true;
    };
    if (d - target.radius < PICK_REACH) {
      if (pick < 0.6) return begin(e, PICK);
      if (pick > 0.78 || !drill()) goUnder(b);
      return;
    }
    if (e.think <= 0) {
      e.think = between(ctx, 0.35, 0.8);
      if (pick < 0.45 && drill()) return;
      if (pick > (e.enraged ? 0.6 : 0.72)) return goUnder(b);
    }
  }
  stalk(b, PICK_REACH, def.speed * (e.enraged ? 1.25 : 1));
}

/** What share of his health the king has left when he goes on from the first stage, and from the second. */
const STAGES = [0.66, 0.33];
const ROAR = 1.2;
const CALL = 1.2;
/** Close enough for the hammer. */
const HAMMER = 2.3;
/** A ring that goes right across the hall, and a crack that goes as far as there is floor. */
const RING = { reach: 15, damage: 14 };
const CRACK = { far: 13, r: 0.5, warn: 0.8, left: 3, damage: 10 };

/** Puts one who fights in stages back to the first of them. */
export function compose(e: EnemyState, def: EnemyDef): void {
  if (def.style !== 'king' && def.style !== 'delver') return;
  if (def.style === 'king') {
    e.special = null;
    delete e.lastSpecial;
    delete e.specialsSeen;
    e.specialIn = 6.8;
  }
  Object.assign(e, { enraged: false, stage: def.style === 'king' ? 1 : 0, molten: false, exposed: 0, guns: 0, chain: 0 });
}

function nextStage({ e, ctx }: Bout): void {
  const at = { actorId: e.id, x: e.x, y: e.y };
  e.stage++;
  e.poise = 0;
  e.moving = false;
  e.guns = 0;
  e.cooldown = 0.3;
  setAction(e, 'roar');
  ctx.events.push({ type: 'stage', stage: e.stage, ...at });
  if (!e.enraged) ctx.events.push({ type: 'enraged', ...at });
  e.enraged = true;
  if (e.stage === 3) e.molten = true;
  for (const p of ctx.state.players) if (p.action !== 'dead' && dist(e.x, e.y, p.x, p.y) < 3.6) knock(p, Math.atan2(p.y - e.y, p.x - e.x), 9);
}

/** His guards first, and when they are gone, men and beasts of the mine up out of the floor. Never more of them than there are players. */
function summon(b: Bout): void {
  const { e, ctx, hall, inside } = b;
  const { state, map } = ctx;
  const most = Math.min(3, state.players.filter(inside).length);
  const court = state.enemies.filter((o) => o !== e && o.roomId === e.roomId && o.action !== 'dead');
  const guards = court.filter((o) => onGuard(o, state));
  let wanted = Math.min(2, most - (court.length - guards.length));
  for (const o of guards) {
    if (wanted <= 0) return;
    o.targetId = anyone(b).id;
    o.mode = 'chase';
    ctx.events.push({ type: 'alert', actorId: o.id });
    wanted--;
  }
  for (let i = 0, tries = 0; i < wanted && tries < 30; tries++) {
    const [turn, far] = [between(ctx, 0, Math.PI * 2), between(ctx, 2, 4)];
    const [x, y] = [e.x + Math.cos(turn) * far, e.y + Math.sin(turn) * far];
    if (x < hall.x0 + 0.5 || x > hall.x1 + 0.5 || y < hall.y0 + 0.5 || y > hall.y1 + 0.5 || !map.isFree(x, y, 0.4)) continue;
    ctx.raise(i % 2 ? 'magmahound' : 'deepminer', x, y, e.roomId);
    i++;
  }
}

/** One crack for each of them, and two more to either side in the last stage. */
function split(b: Bout, x: number, y: number): void {
  const { e, ctx, inside, target } = b;
  const { far, ...crack } = CRACK;
  const dirs = ctx.state.players.filter(inside).map((p) => Math.atan2(p.y - y, p.x - x));
  if (e.stage === 3) for (const off of [-0.5, 0.5]) dirs.push(Math.atan2(target.y - y, target.x - x) + off);
  for (const dir of dirs) {
    const to = along(ctx.map, x, y, dir, far, true);
    spoil(e, { kind: 'fissure', x, y, toX: to.x, toY: to.y, ...crack }, ctx);
  }
}

export function king(b: Bout): void {
  const { e, target, def, ctx, inside } = b;
  const { dt, map, events, state } = ctx;
  e.specialIn = (e.specialIn ?? 6.8) - dt;
  if (e.action === 'kingSpecial' && e.special) return runSpecial(b, e.special);
  e.special = null;
  // Whatever else may have shaken him meanwhile, he is down until his core has caught again.
  if (e.exposed > 0) return stagger(e, e.exposed);
  if (e.stage === 3 && !e.molten) {
    e.molten = true;
    e.moving = false;
    shock(e, e.x, e.y, RING.reach, RING.damage, ctx);
    return setAction(e, 'roar');
  }
  if (e.action === 'roar' || e.action === 'call') {
    e.moving = false;
    if (e.actionTime < (e.action === 'roar' ? ROAR : CALL)) return;
    if (e.action === 'call') summon(b);
    setAction(e, 'idle');
    return;
  }
  if (e.stage < 3 && e.hp < e.maxHp * STAGES[e.stage - 1] && e.action !== 'attack') return nextStage(b);

  const d = dist(e.x, e.y, target.x, target.y);
  const to = Math.atan2(target.y - e.y, target.x - e.x);
  if (e.action === 'attack') {
    const move = attackOf(e);
    const { phase } = attackPhase(move, e.actionTime);
    e.moving = false;
    if (move.windup - e.actionTime > (e.move === SWING ? 0 : 0.24)) e.facing = turnTowards(e.facing, to, def.turnRate * dt);
    whoosh(e, def, ctx);
    if (e.move === SWING && phase !== 'recovery' && d > e.radius + target.radius + 0.3) {
      const pace = phase === 'windup' ? def.creep : def.lunge;
      map.move(e, Math.cos(e.facing) * pace * dt, Math.sin(e.facing) * pace * dt);
      keepIn(b);
    } else if (e.move !== SWING && landing(e, move.windup, dt)) {
      const [x, y] = [e.x + Math.cos(e.facing) * move.ahead!, e.y + Math.sin(e.facing) * move.ahead!];
      events.push({ type: 'slam', actorId: e.id, x, y });
      if (e.move === POUND) shock(e, x, y, RING.reach, RING.damage, ctx);
      else split(b, x, y);
    }
    if (e.actionTime < attackDuration(move)) return;
    if (e.stage === 3 && e.move === SWING && e.chain < 1 && nextRandom(state) < 0.5) {
      e.chain++;
      return begin(e, POUND);
    }
    e.chain = 0;
    setAction(e, 'idle');
    e.cooldown = rest(def, ctx) * (e.stage === 3 ? 0.75 : 1);
    return;
  }

  if (e.cooldown <= 0 && (e.specialIn ?? 0) <= 0 && beginSpecial(b)) return;
  e.guns -= dt;
  if (e.cooldown <= 0 && inside(target) && Math.abs(angleDiff(to, e.facing)) < 0.5) {
    if (e.stage > 1 && e.guns <= 0) {
      e.guns = between(ctx, 20, 26);
      e.moving = false;
      return setAction(e, 'call');
    }
    const pick = nextRandom(state);
    if (d - target.radius < HAMMER) return begin(e, pick < 0.5 ? SWING : e.stage > 1 && pick > 0.75 ? RIFT : POUND);
    if (e.think <= 0) {
      e.think = between(ctx, 0.5, 1);
      if (pick < 0.22) return begin(e, POUND);
      if (e.stage > 1 && pick < 0.55) return begin(e, RIFT);
    }
  }
  stalk(b, HAMMER, def.speed * (e.stage === 1 ? 1 : 1.2));
}
