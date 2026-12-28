/**
 * How foes think. They share the same senses, and none of them simply walks at you:
 *
 * pack:     skeletons, who spread out round you, and leap at whoever backs away.
 * skirmish: bandits, who circle, dart in and out, throw hatchets, and run to their friends when hurt.
 * heavy:    armoured knights, who hold their post and make you come to them, unless they are shot at.
 * archer:   crossbowmen, who keep their distance and never stand still for long.
 * lurker:   the drowned, who keep to the water, follow you beneath it and go back to it.
 * rush:     a mimic, which has waited long enough.
 *
 * All but the angry stay in the room they belong to. A corridor full of foes in a row is
 * nobody's idea of a fight, so they wait inside for you to come back.
 */
import { setAction, stagger, walk } from './actor';
import { holdHall } from './bosses';
import { attackDuration, attackOf, attackPhase, hidden } from './combat';
import { ENEMIES, type EnemyDef } from './data/enemies';
import { TAU, angleDiff, clamp, dist, nextRandom, turnTowards, type Vec } from './math';
import { RISE_TIME, approach, between, inRoom, mayEngage, rest, surface, whoosh, type AiContext } from './senses';
import type { EnemyState, PlayerState } from './types';

export { RISE_TIME };

/** What a foe can be after: someone, or something bound to them. */
type Prey = Pick<PlayerState, 'id' | 'x' | 'y' | 'action' | 'radius' | 'facing'>;

/** Bosses keep their minds on the living. */
const preyFor = (e: EnemyState, ctx: AiContext): Prey[] => (ENEMIES[e.type].boss ? ctx.state.players : [...ctx.state.players, ...ctx.state.servants]);

/** How much faster than others some of them live. */
const SWIFT = 1.25;
const FRENZIED = 1.2;
const BEREFT = 1.3;
/** How well they see in a room with its lamps out. */
const DIM = 0.6;

/** How much of his speed someone keeps when the cold is on him. */
const CHILLED = 0.5;
const CHILLED_BOSS = 0.8;
/** How long it takes to go back into the water. */
export const SINK_TIME = 0.6;
/** Seconds for which the friends of someone who has been struck will follow whoever did it out of their room. */
const FRIENDS_GRUDGE = 3;
/** How far a shout carries. */
const SHOUT = 7;
/** Behind his back a foe notices this much of what he would in front. */
const BEHIND = 0.5;
/** How far from the water the drowned will go. */
const ASHORE = 3.4;
/** How far from his post an armoured knight will meet you. */
const POST = 5.5;

function alert(e: EnemyState, target: Prey, ctx: AiContext): void {
  e.targetId = target.id;
  e.mode = 'startle';
  e.unseen = 0;
  // A moment to react, so a room does not pounce as one.
  e.think = between(ctx, 0.15, 0.6);
  e.cooldown = Math.max(e.cooldown, between(ctx, 0.2, 0.9));
  e.trick = Math.max(e.trick, between(ctx, 0.8, 2.5));
  ctx.events.push({ type: 'alert', actorId: e.id });
}

/** Tells the others nearby. */
function shout(e: EnemyState, target: Prey, ctx: AiContext): void {
  for (const ally of ctx.state.enemies) {
    if (ally === e || ally.roomId !== e.roomId || ally.action === 'dead' || hidden(ally) || dist(e.x, e.y, ally.x, ally.y) >= SHOUT) continue;
    if (e.grudge > 0) ally.grudge = Math.max(ally.grudge, FRIENDS_GRUDGE);
    if (ally.targetId === null) alert(ally, target, ctx);
  }
}

function look(e: EnemyState, def: EnemyDef, ctx: AiContext): Prey | null {
  const room = ctx.map.dungeon.rooms[e.roomId];
  let best: Prey | null = null;
  let bestD = Infinity;
  for (const p of preyFor(e, ctx)) {
    if (p.action === 'dead') continue;
    const d = dist(e.x, e.y, p.x, p.y);
    if (d >= bestD) continue;
    if (def.boss) {
      // A boss waits for guests to come in.
      if (!inRoom(room, p.x, p.y, 0.4)) continue;
    } else {
      const ahead = Math.abs(angleDiff(Math.atan2(p.y - e.y, p.x - e.x), e.facing)) < Math.PI * 0.6;
      if (d > def.sight * (ahead ? 1 : BEHIND) * (room.mod === 'dark' ? DIM : 1) || !ctx.map.lineOfSight(e.x, e.y, p.x, p.y)) continue;
    }
    best = p;
    bestD = d;
  }
  return best;
}

export function updateEnemy(e: EnemyState, given: AiContext): void {
  const def = ENEMIES[e.type];
  // Time itself goes slower for the chilled, so that steps, swings and pauses all drag alike.
  const cold = e.chill > 0 ? (def.boss ? CHILLED_BOSS : CHILLED) : 1;
  e.chill = Math.max(0, e.chill - given.dt);
  e.weak = Math.max(0, e.weak - given.dt);
  e.dread = Math.max(0, e.dread - given.dt);
  const { mod } = given.map.dungeon.rooms[e.roomId];
  const quick = (e.elite === 'swift' ? SWIFT : 1) * (mod === 'frenzied' ? FRENZIED : 1) * (e.type === 'twin' && e.enraged ? BEREFT : 1);
  const pace = cold * quick;
  const ctx = pace === 1 ? given : { ...given, dt: given.dt * pace };
  const { dt } = ctx;
  e.actionTime += dt;
  if (e.action === 'dead') return;
  if (e.action === 'sunk') return lieInWait(e, ctx);
  if (e.action === 'rise') {
    if (e.actionTime >= RISE_TIME) setAction(e, 'idle');
    return;
  }
  if (e.action === 'sink') {
    if (e.actionTime < SINK_TIME) return;
    setAction(e, 'sunk');
    e.targetId = null;
    e.mode = 'idle';
    return;
  }

  e.cooldown -= dt;
  e.trick -= dt;
  e.think -= dt;
  e.grudge = Math.max(0, e.grudge - dt);
  e.poise = Math.max(0, e.poise - 14 * dt);

  if (e.action === 'stagger') {
    e.moving = false;
    if (e.actionTime < e.staggerFor) return;
    setAction(e, 'idle');
  }

  if (e.dread > 0) return cower(e, def, ctx);

  let target = preyFor(e, ctx).find((p) => p.id === e.targetId && p.action !== 'dead') ?? null;
  if (!target) {
    e.targetId = null;
    target = look(e, def, ctx);
    if (target) {
      alert(e, target, ctx);
      shout(e, target, ctx);
    }
  } else if (e.mode === 'idle' || e.mode === 'return') {
    // Struck out of nowhere.
    alert(e, target, ctx);
    shout(e, target, ctx);
  }

  if (!target) return goHome(e, def, ctx);
  if (def.style === 'boss' || def.style === 'captain' || def.style === 'caller') return holdHall(e, target as PlayerState, def, ctx);

  const sees = ctx.map.lineOfSight(e.x, e.y, target.x, target.y);
  e.unseen = sees ? 0 : e.unseen + dt;
  if (e.unseen > 7) {
    e.targetId = null;
    e.mode = 'return';
    return;
  }
  const foe: Foe = { target, d: Math.hypot(target.x - e.x, target.y - e.y) || 1e-6, to: Math.atan2(target.y - e.y, target.x - e.x), sees };

  if (def.style === 'thief') return makeOff(e, def, foe, ctx);
  if (e.action === 'attack') return carryOut(e, def, foe, ctx);
  if (e.mode === 'startle') {
    // Turns to face you, but does not move yet.
    e.facing = turnTowards(e.facing, foe.to, 8 * dt);
    e.moving = false;
    setAction(e, 'idle');
    if (e.think <= 0) e.mode = 'chase';
    return;
  }

  // You have left the room, and he has nothing against you. He will be here when you come back.
  const away = e.grudge <= 0 && foe.d > 2.6 && !inRoom(ctx.map.dungeon.rooms[e.roomId], target.x, target.y, -1.2);
  if (def.style === 'archer') return shootFrom(e, def, foe, ctx, away);
  if (away) return holdGround(e, def, foe, ctx);
  if (def.style === 'lurker' && backToTheWater(e, def, foe, ctx)) return;
  if (def.style === 'heavy' && !def.boss && keepPost(e, def, foe, ctx)) return;
  if (def.style === 'skirmish' && runToFriends(e, def, foe, ctx)) return;
  if (tryTrick(e, def, foe, ctx)) return;
  closeIn(e, def, foe, ctx);
}

/** Whatever it was about, it forgets it, and gets as far from the nearest player as it can. */
function cower(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  const [near] = ctx.state.players.filter((p) => p.action !== 'dead').sort((a, b) => dist(a.x, a.y, e.x, e.y) - dist(b.x, b.y, e.x, e.y));
  if (!near) return;
  const away = Math.atan2(e.y - near.y, e.x - near.x);
  // Up against a wall it slides along it.
  const way = ctx.map.isFree(e.x + Math.cos(away) * 0.6, e.y + Math.sin(away) * 0.6, e.radius) ? away : away + e.strafe * 1.3;
  step(e, def, ctx, { x: Math.cos(way), y: Math.sin(way) }, def.speed * 1.15, null);
}

/** The one he is fighting, how far off, in what direction, and whether he can see them. */
interface Foe {
  target: Prey;
  d: number;
  to: number;
  sees: boolean;
}

/** Is the target walking off? */
function leaving({ target, to }: Foe, ctx: AiContext): boolean {
  const v = ctx.drift.get(target.id);
  return v !== undefined && v.x * Math.cos(to) + v.y * Math.sin(to) > 1.6;
}

/** Takes a step, facing the target or the way he is going. Turns about if something is in the way. */
function step(e: EnemyState, def: EnemyDef, ctx: AiContext, v: Vec, speed: number, face: number | null): void {
  const length = Math.hypot(v.x, v.y);
  if (length > 0.01) {
    walk(e, ctx.map, (v.x / length) * speed, (v.y / length) * speed, ctx.dt, def.seaborn);
    if (!e.moving) e.strafe = e.strafe === 1 ? -1 : 1;
  } else e.moving = false;
  const heading = face ?? (length > 0.01 ? Math.atan2(v.y, v.x) : e.facing);
  e.facing = turnTowards(e.facing, heading, (def.style === 'heavy' ? def.turnRate : 9) * ctx.dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

function begin(e: EnemyState, move: number): void {
  e.move = move;
  setAction(e, 'attack');
  e.struck = [];
  e.moving = false;
}

/** The other way he has of reaching someone: a leap, a throw or a charge. Backing away invites it. */
function tryTrick(e: EnemyState, def: EnemyDef, foe: Foe, ctx: AiContext): boolean {
  const { trick } = def;
  if (!trick || e.trick > 0 || !foe.sees || foe.d < trick.from || foe.d > trick.to || (trick.provoked && e.grudge <= 0)) return false;
  if (Math.abs(angleDiff(foe.to, e.facing)) > 0.5) return false;
  if (nextRandom(ctx.state) >= (leaving(foe, ctx) ? 0.9 : trick.odds)) {
    e.trick = 0.6;
    return false;
  }
  const { target } = foe;
  const open = attackOf({ ...e, move: trick.move }).ranged ? ctx.map.clearShot(e.x, e.y, target.x, target.y, 0.15) : ctx.nav.clearPath(e.x, e.y, target.x, target.y, e.radius);
  if (!open || !mayEngage(e, target.id, ctx)) {
    e.trick = 0.3;
    return false;
  }
  begin(e, trick.move);
  e.trick = between(ctx, trick.wait[0], trick.wait[1]);
  return true;
}

/** Sees a blow through, from the first twitch until he has recovered from it. */
function carryOut(e: EnemyState, def: EnemyDef, { target, d, to }: Foe, ctx: AiContext): void {
  const { dt, map, events } = ctx;
  const move = attackOf(e);
  const { phase } = attackPhase(move, e.actionTime);
  const left = move.windup - e.actionTime;
  e.moving = false;
  // What comes from a distance is aimed a moment before it comes, so a late step to the side is enough.
  if (left > (move.ranged || move.shape === 'charge' ? 0.14 : 0)) {
    e.facing = turnTowards(e.facing, to, def.turnRate * dt);
    if (move.pounce) {
      // Far enough to come down on someone who is walking away, and a little over.
      const v = ctx.drift.get(target.id);
      const gain = v ? v.x * Math.cos(to) + v.y * Math.sin(to) : 0;
      e.burst = clamp((d - e.radius - target.radius + 0.4 + gain * (left + move.active)) / move.active, 5, move.speed!);
    }
  }
  const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];

  if (move.ranged) {
    if (phase !== 'windup' && !e.struck.length) loose(e, move.ranged, ctx);
  } else {
    whoosh(e, def, ctx);
    if (move.shape === 'charge') {
      if (phase === 'windup' && move.run && d > 1.6) map.move(e, cx * move.run * dt, cy * move.run * dt);
      if (phase === 'active') {
        const want = (move.pounce ? e.burst : move.speed!) * dt;
        const [x, y] = [e.x, e.y];
        map.move(e, cx * want, cy * want);
        const got = Math.hypot(e.x - x, e.y - y);
        e.walked += got;
        const met = e.struck.includes(target.id);
        if (got < want * 0.6 && def.style === 'heavy' && !met) {
          // Straight into the stonework.
          events.push({ type: 'crash', actorId: e.id, x: e.x + cx * e.radius, y: e.y + cy * e.radius });
          stagger(e, 1.5);
          e.cooldown = 0.4;
          return;
        }
        if (met || got < want * 0.6) e.actionTime = move.windup + move.active;
      }
    } else {
      // Close in while winding up, then step into the blow.
      const pace = phase === 'windup' ? def.creep : phase === 'active' ? def.lunge : 0;
      if (pace > 0 && d > e.radius + target.radius + 0.25) map.move(e, cx * pace * dt, cy * pace * dt);
    }
  }
  if (e.actionTime < attackDuration(move)) return;
  e.move = 0;
  setAction(e, 'idle');
  e.cooldown = rest(def, ctx);
  if (def.style === 'skirmish') {
    e.mode = 'retreat';
    e.think = between(ctx, 0.35, 0.75);
  }
}

/** Lets fly. */
function loose(e: EnemyState, speed: number, ctx: AiContext): void {
  e.struck.push(e.id);
  const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];
  const from = ctx.map.clearShot(e.x, e.y, e.x + cx * 0.5, e.y + cy * 0.5) ? 0.5 : 0;
  const kind = e.type === 'crossbow' ? 'bolt' : 'axe';
  ctx.state.bolts.push({ id: ctx.state.nextId++, kind, heavy: false, might: 1, bounce: 0, struck: [], ownerId: e.id, fromPlayer: false, x: e.x + cx * from, y: e.y + cy * from, vx: cx * speed, vy: cy * speed, life: 1.4 });
  ctx.events.push({ type: 'shot', actorId: e.id, kind, heavy: false, x: e.x, y: e.y, dir: e.facing });
}

/** Where in the ring round their quarry this one of the pack belongs. */
function placeInRing(e: EnemyState, { target }: Foe, ctx: AiContext): number {
  const pack = ctx.state.enemies.filter((o) => o.targetId === target.id && ENEMIES[o.type].style === 'pack' && o.action !== 'dead' && !hidden(o));
  const i = pack.indexOf(e);
  const first = Math.atan2(pack[0].y - target.y, pack[0].x - target.x);
  // One before you, the next to either side, and the rest behind.
  return first + (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * TAU) / Math.max(3, pack.length);
}

/** Gets within reach, each kind in its own manner, and strikes when it is his turn. */
function closeIn(e: EnemyState, def: EnemyDef, foe: Foe, ctx: AiContext): void {
  const { target, d, to, sees } = foe;
  if (e.think <= 0) {
    e.think = between(ctx, 0.5, 1.2);
    e.strafe = nextRandom(ctx.state) < 0.5 ? -1 : 1;
    if (e.mode !== 'chase') e.mode = 'chase';
  }
  const gap = d - target.radius; // from the middle of him to their body
  const inReach = sees && gap <= def.attack.reach * (def.style === 'heavy' ? 0.92 : 0.85);
  const mayAttack = e.cooldown <= 0 && mayEngage(e, target.id, ctx);

  if (inReach && mayAttack && e.mode !== 'retreat') {
    e.facing = turnTowards(e.facing, to, def.turnRate * ctx.dt);
    if (Math.abs(angleDiff(to, e.facing)) < 0.6) begin(e, 0);
    return;
  }

  const [ux, uy] = [Math.cos(to), Math.sin(to)];
  const side = { x: -uy * e.strafe, y: ux * e.strafe };
  if (e.mode === 'retreat') return step(e, def, ctx, { x: -ux + side.x * 0.6, y: -uy + side.y * 0.6 }, def.speed * 0.8, to);

  if (def.style === 'pack' && sees) {
    const place = placeInRing(e, foe, ctx);
    const off = angleDiff(place, to + Math.PI);
    if (d < 3.4 && (Math.abs(off) > 0.45 || !mayAttack)) {
      // Round to his own side of you, a little out of reach.
      e.mode = 'circle';
      const hold = 2.1;
      const radial = d > hold + 0.35 ? 0.8 : d < hold - 0.25 ? -0.9 : 0;
      const turn = Math.abs(off) > 0.2 ? Math.sign(off) : e.strafe * 0.25;
      return step(e, def, ctx, { x: ux * radial + uy * turn, y: uy * radial - ux * turn }, def.speed * (Math.abs(off) > 0.8 ? 1.15 : 0.7), to);
    }
    if (d >= 3.4) {
      // To where you are going rather than where you are, and at a run.
      const v = ctx.drift.get(target.id) ?? { x: 0, y: 0 };
      const goal = { x: target.x + v.x * 0.7 + Math.cos(place) * 1.9, y: target.y + v.y * 0.7 + Math.sin(place) * 1.9 };
      const dir = approach(e, ctx.map.isFree(goal.x, goal.y, e.radius) && ctx.map.lineOfSight(target.x, target.y, goal.x, goal.y) ? goal : target, ctx);
      e.mode = 'chase';
      return step(e, def, ctx, dir, def.speed * 1.5, d < 5 ? to : null);
    }
  }

  if (!mayAttack && sees && d < 4.5) {
    // Waiting for an opening: hold at a distance and circle.
    e.mode = 'circle';
    const nimble = def.style === 'skirmish';
    const hold = nimble ? 2.9 : 1.7;
    const radial = d > hold + 0.35 ? 1 : d < hold - 0.35 ? -1 : 0;
    const swirl = nimble ? 1 : def.style === 'heavy' ? 0.15 : 0.45;
    return step(e, def, ctx, { x: ux * radial + side.x * swirl, y: uy * radial + side.y * swirl }, def.speed * (nimble ? 0.7 : 0.5), to);
  }
  if (inReach) return step(e, def, ctx, { x: 0, y: 0 }, 0, to);
  e.mode = 'chase';
  step(e, def, ctx, approach(e, target, ctx), def.speed, sees && d < 4 ? to : null);
}

/** Waits in his own room for you, out of line with the door and not all in one spot. */
function holdGround(e: EnemyState, def: EnemyDef, foe: Foe, ctx: AiContext): void {
  const room = ctx.map.dungeon.rooms[e.roomId];
  e.mode = 'hold';
  if (tryTrick(e, def, foe, ctx)) return;
  if (!inRoom(room, e.x, e.y, 1)) return step(e, def, ctx, approach(e, { x: e.homeX, y: e.homeY }, ctx), def.speed, foe.d < 5 ? foe.to : null);
  if (e.think <= 0) {
    e.think = between(ctx, 0.8, 2);
    e.strafe = nextRandom(ctx.state) < 0.5 ? -1 : 1;
  }
  const near = foe.d < 4.5 ? -0.6 : 0;
  step(e, def, ctx, { x: Math.cos(foe.to) * near - Math.sin(foe.to) * e.strafe * 0.5, y: Math.sin(foe.to) * near + Math.cos(foe.to) * e.strafe * 0.5 }, def.speed * 0.35, foe.to);
}

/** An armoured knight does not follow. He stands where he was put, facing you. True if that is what he is doing. */
function keepPost(e: EnemyState, def: EnemyDef, foe: Foe, ctx: AiContext): boolean {
  const { target, d, to } = foe;
  if (e.grudge > 0 || d < 3 || dist(target.x, target.y, e.homeX, e.homeY) < POST) return false;
  e.mode = 'hold';
  const back = dist(e.x, e.y, e.homeX, e.homeY) > 0.6;
  step(e, def, ctx, back ? approach(e, { x: e.homeX, y: e.homeY }, ctx) : { x: 0, y: 0 }, def.speed * 0.75, to);
  return true;
}

/** Badly hurt, once: off to whichever friend is furthest from you. */
function runToFriends(e: EnemyState, def: EnemyDef, { target, d }: Foe, ctx: AiContext): boolean {
  if (e.mode !== 'flee') {
    if (e.fled || e.hp > e.maxHp * 0.4 || d > 5) return false;
    if (!ctx.state.enemies.some((o) => o !== e && o.roomId === e.roomId && o.action !== 'dead' && !hidden(o))) return false;
    e.fled = true;
    e.mode = 'flee';
    e.think = between(ctx, 1.6, 2.6);
  }
  if (e.think <= 0) {
    e.mode = 'chase';
    return false;
  }
  let friend: Vec = { x: e.homeX, y: e.homeY };
  let far = -1;
  for (const o of ctx.state.enemies) {
    if (o === e || o.roomId !== e.roomId || o.action === 'dead' || hidden(o)) continue;
    const gap = dist(o.x, o.y, target.x, target.y);
    if (gap > far) [friend, far] = [o, gap];
  }
  const v = dist(e.x, e.y, friend.x, friend.y) > 1.6 ? approach(e, friend, ctx) : { x: e.x - target.x, y: e.y - target.y };
  step(e, def, ctx, v, def.speed * 1.2, null);
  return true;
}

/** Seconds from being seen until he is gone, and how he runs: so long at a time, and so long to get his breath back. */
const GETAWAY = 17;
const SPRINT = 3.2;
const PANT = 1.4;

/** A thief keeps out of reach, stops for breath, and is off through some hole in the wall before long. */
function makeOff(e: EnemyState, def: EnemyDef, { d, to }: Foe, ctx: AiContext): void {
  const { state, map } = ctx;
  if (e.guns <= 0) e.guns = GETAWAY;
  e.guns -= ctx.dt;
  if (e.guns <= 0) {
    ctx.events.push({ type: 'escaped', actorId: e.id, x: e.x, y: e.y });
    state.enemies = state.enemies.filter((o) => o !== e);
    return;
  }
  const breath = (GETAWAY - e.guns) % (SPRINT + PANT);
  if (breath > SPRINT) return step(e, def, ctx, { x: 0, y: 0 }, 0, to);
  const room = map.dungeon.rooms[e.roomId];
  if (e.think <= 0 || !e.beat || dist(e.x, e.y, e.beat[0].x, e.beat[0].y) < 0.5) {
    e.think = between(ctx, 0.5, 0.9);
    let best = -Infinity;
    for (let i = 0; i < 16; i++) {
      const [x, y] = [between(ctx, room.x0 + 0.6, room.x1 + 0.4), between(ctx, room.y0 + 0.6, room.y1 + 0.4)];
      if (!map.isFree(x, y, e.radius)) continue;
      // Away from everyone, and not by way of whoever is after him.
      const past = Math.abs(angleDiff(Math.atan2(y - e.y, x - e.x), to)) < 0.9 && d < 5 ? 5 : 0;
      const score = Math.min(...state.players.filter((p) => p.action !== 'dead').map((p) => dist(p.x, p.y, x, y))) - past - dist(e.x, e.y, x, y) * 0.15;
      if (score > best) [best, e.beat] = [score, [{ x, y }]];
    }
  }
  step(e, def, ctx, e.beat ? approach(e, e.beat[0], ctx) : { x: 0, y: 0 }, def.speed, null);
}

/** Whether there is water within reach of a point. */
function byWater(x: number, y: number, r: number, ctx: AiContext): boolean {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (ctx.map.inWater(tx + 0.5, ty + 0.5) && dist(x, y, tx + 0.5, ty + 0.5) < r) return true;
    }
  }
  return false;
}

/** The drowned do not like it on land. If you stay away from the water he goes back to it, unless he is the last. */
function backToTheWater(e: EnemyState, def: EnemyDef, { target, d }: Foe, ctx: AiContext): boolean {
  if (d < 2.4 || byWater(target.x, target.y, ASHORE, ctx) || !ctx.map.inWater(e.homeX, e.homeY)) return false;
  const others = ctx.state.enemies.filter((o) => o !== e && o.roomId === e.roomId && o.action !== 'dead');
  if (!others.some((o) => !hidden(o) && o.action !== 'sink') || others.some((o) => ENEMIES[o.type].boss)) return false;
  if (ctx.map.inWater(e.x, e.y) && !e.wave) {
    e.moving = false;
    setAction(e, 'sink');
    ctx.events.push({ type: 'rise', actorId: e.id, x: e.x, y: e.y });
    return true;
  }
  e.mode = 'return';
  step(e, def, ctx, approach(e, { x: e.homeX, y: e.homeY }, ctx), def.speed, null);
  e.mode = 'chase';
  return true;
}

/** Hidden until his moment: in an ambush until the bars come down, or under water until someone wades close. */
function lieInWait(e: EnemyState, ctx: AiContext): void {
  const { state, map, dt } = ctx;
  const room = map.dungeon.rooms[e.roomId];
  const mates = state.enemies.filter((o) => o.roomId === e.roomId && o.action !== 'dead');
  const living = state.players.filter((p) => p.action !== 'dead' && inRoom(room, p.x, p.y, state.rooms[e.roomId].locked ? 0 : 0.4));
  const nearest = (from: PlayerState[]) => from.reduce<PlayerState | null>((a, p) => (!a || dist(p.x, p.y, e.x, e.y) < dist(a.x, a.y, e.x, e.y) ? p : a), null);
  const comeFor = (p: PlayerState) => {
    e.targetId = p.id;
    e.mode = 'chase';
    e.facing = Math.atan2(p.y - e.y, p.x - e.x);
    surface(e, ctx);
  };

  if (e.wave > 0) {
    const guest = nearest(living);
    if (!state.rooms[e.roomId].locked || !guest) return;
    // The second half come when the first are all but done for. One who has gone back into the water does not hold them up.
    if (e.wave > 1) {
      if (mates.filter((o) => o.wave < 2 && (o.wave > 0 || o.action !== 'sunk')).length > 1) return;
      for (const o of mates) o.wave = Math.min(o.wave, 1);
    }
    e.think -= dt;
    if (e.think > 0) return;
    e.wave = 0;
    comeFor(guest);
    return;
  }

  // The captain's own men come when he calls, and not before.
  if (mates.some((o) => ENEMIES[o.type].boss)) return;
  const last = mates.every((o) => o.action === 'sunk');
  const close = nearest(state.players.filter((p) => p.action !== 'dead'));
  if (!close) return;
  const d = dist(close.x, close.y, e.x, e.y);
  if (d < 2.8 || (last && living.includes(close))) return comeFor(close);
  if (d > 9 || !living.includes(close)) return;
  // Beneath the surface he keeps level with whoever is walking by.
  const pace = (ENEMIES[e.type].speed * 0.9 * dt) / d;
  const [x, y] = [e.x + (close.x - e.x) * pace, e.y + (close.y - e.y) * pace];
  for (const [nx, ny] of [[x, y], [x, e.y], [e.x, y]]) {
    if (!map.inWater(nx, ny) || !map.isFree(nx, ny, e.radius)) continue;
    e.x = nx;
    e.y = ny;
    return;
  }
}

const RANGE = { flee: 3.4, near: 5, far: 8 };

/** Keeps a room's length away, stops to aim, looses, and draws again on the move. */
function shootFrom(e: EnemyState, def: EnemyDef, foe: Foe, ctx: AiContext, away: boolean): void {
  const { target, d, to } = foe;
  const { dt, map } = ctx;
  if (e.think <= 0) {
    e.think = between(ctx, 0.7, 1.6);
    e.strafe = nextRandom(ctx.state) < 0.5 ? -1 : 1;
  }
  const clear = map.clearShot(e.x, e.y, target.x, target.y, 0.12);
  if (away && !clear) return holdGround(e, def, foe, ctx);
  if (clear && d < def.attack.reach && e.cooldown <= 0 && mayEngage(e, target.id, ctx)) {
    e.facing = turnTowards(e.facing, to, 9 * dt);
    e.moving = false;
    if (Math.abs(angleDiff(to, e.facing)) < 0.35) {
      begin(e, 0);
      ctx.events.push({ type: 'swing', actorId: e.id, weapon: def.weapon });
    } else setAction(e, 'idle');
    return;
  }

  const [ux, uy] = [Math.cos(to), Math.sin(to)];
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
  step(e, def, ctx, v, def.speed * pace, clear ? to : null);
}

/** Back to where he was, or to and fro on his beat. */
function goHome(e: EnemyState, def: EnemyDef, ctx: AiContext): void {
  if (def.boss && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 90 * ctx.dt);
  const { beat } = e;
  if (e.mode !== 'return' && beat) {
    const at = beat[e.leg % beat.length];
    if (dist(e.x, e.y, at.x, at.y) < 0.4) {
      e.leg = (e.leg + 1) % beat.length;
      e.think = between(ctx, 1.2, 3.8);
    }
    e.mode = 'idle';
    return step(e, def, ctx, e.think > 0 ? { x: 0, y: 0 } : approach(e, at, ctx), def.speed * 0.45, null);
  }
  const d = dist(e.x, e.y, e.homeX, e.homeY);
  if (e.mode === 'return' && d > 0.3) return step(e, def, ctx, approach(e, { x: e.homeX, y: e.homeY }, ctx), def.speed * 0.6, null);
  e.mode = 'idle';
  e.moving = false;
  setAction(e, 'idle');
}
