/**
 * The warlock's bound dead. They walk at their master's side, go for whatever has noticed the party, and draw its
 * blows. Wraiths keep their distance and shoot.
 */
import { setAction, walk } from './actor';
import { attackDuration, attackOf, attackPhase, hidden } from './combat';
import { knows } from './build';
import { ENEMIES } from './data/enemies';
import { RAISES, type RaiseId } from './data/worn';
import type { AttackDef } from './data/classes';
import { clamp, dist, turnTowards } from './math';
import { RISE_TIME, approach, whoosh, type AiContext } from './senses';
import type { Entity, EnemyState, PlayerState } from './types';

export const BOUND_HEALTH = 55;
export const GRAVEBOUND = 1.5;
/** How far from their master a foe may be for a servant to go after it. */
const HUNT = 8;
/**
 * How near it comes to its master before it stops, and how far they must be before it sets off again. Were these one
 * and the same it would start and stop several times a second.
 */
const HEEL = 1.5;
const STRAYS = 2.5;
/** Left this far behind, it comes up again beside them. */
const LOST = 11;
/** A wraith backs away from whoever is nearer than this. */
const ALOOF = 3.2;
/** Seconds its bones lie before they are gone. */
const LIES = 2;

/** Anyone on the players' side: a player, or something bound to one. */
export const friend = (e: Entity): boolean => e.kind === 'player' || e.owner !== undefined;

export const raiseOf = (p: PlayerState): RaiseId => p.worn?.raise ?? 'skeletons';
/** How many one warlock can hold. */
export const mostFor = (p: PlayerState): number => RAISES[raiseOf(p)].most + (p.boons.includes('legion') ? 1 : 0) + (knows(p, 'w_army') ? 1 : 0);

function crumble(e: EnemyState): void {
  e.hp = 0;
  setAction(e, 'dead');
  e.moving = false;
}

/** A free spot near someone, ahead of them if there is one. */
export function beside(p: PlayerState, map: AiContext['map'], turn = 0, radius = 0.3): { x: number; y: number } {
  for (const off of [turn, turn + 1.6, turn - 1.6, turn + 3.1]) {
    const [x, y] = [p.x + Math.cos(p.facing + off) * 1.1, p.y + Math.sin(p.facing + off) * 1.1];
    if (map.isFree(x, y, radius) && map.lineOfSight(p.x, p.y, x, y)) return { x, y };
  }
  return { x: p.x, y: p.y };
}

/** Lets a wraith's bolt go. It is on the players' side, and passes through them. */
function loose(e: EnemyState, attack: AttackDef, { state, map, events }: AiContext): void {
  e.struck.push(-1);
  const [cx, cy] = [Math.cos(e.facing), Math.sin(e.facing)];
  const from = map.clearShot(e.x, e.y, e.x + cx * 0.4, e.y + cy * 0.4) ? 0.4 : 0;
  const speed = attack.ranged!;
  state.bolts.push({ id: state.nextId++, kind: 'hex', heavy: false, might: 1, bounce: 0, struck: [], ownerId: e.id, fromPlayer: true, x: e.x + cx * from, y: e.y + cy * from, vx: cx * speed, vy: cy * speed, life: attack.reach / speed });
  events.push({ type: 'shot', actorId: e.id, kind: 'hex', heavy: false, x: e.x, y: e.y, dir: e.facing });
}

/** The way out from someone too near, or null in a corner. */
function wayBack(e: EnemyState, away: number, map: AiContext['map']): number | null {
  for (const off of [0, 0.7, -0.7, 1.4, -1.4]) if (map.isFree(e.x + Math.cos(away + off) * 0.6, e.y + Math.sin(away + off) * 0.6, e.radius)) return away + off;
  return null;
}

export function updateServant(e: EnemyState, ctx: AiContext): void {
  const { dt, state, map } = ctx;
  const def = ENEMIES[e.type];
  const attack = attackOf(e);
  const speed = def.speed * RAISES[e.raise ?? 'skeletons'].speed;
  const master = state.players.find((p) => p.id === e.owner);
  if (e.decoyLeft !== undefined) {
    e.decoyLeft = Math.max(0, e.decoyLeft - dt);
    if (!master || master.action === 'dead' || e.decoyLeft <= 0) return crumble(e);
    e.actionTime += dt;
    if (e.action === 'rise' && e.actionTime >= RISE_TIME) setAction(e, 'idle');
    return;
  }
  const wild = !!master?.spans.w_frenzy;
  // In a frenzy their arms go faster too.
  e.actionTime += wild && e.action === 'attack' ? dt * 1.5 : dt;
  if (e.action === 'dead') return;
  if (!master || master.action === 'dead') return crumble(e);
  if (e.action === 'rise') {
    if (e.actionTime >= RISE_TIME) setAction(e, 'idle');
    return;
  }
  e.cooldown -= dt;
  e.poise = Math.max(0, e.poise - 14 * dt);
  if (e.action === 'stagger') {
    e.moving = false;
    if (e.actionTime < e.staggerFor) return;
    setAction(e, 'idle');
  }

  if (e.action === 'attack') {
    const move = attack;
    const { phase } = attackPhase(move, e.actionTime);
    const mark = state.enemies.find((o) => o.id === e.targetId);
    if (mark && phase === 'windup') e.facing = turnTowards(e.facing, Math.atan2(mark.y - e.y, mark.x - e.x), def.turnRate * dt);
    if (move.ranged) {
      if (phase !== 'windup' && !e.struck.includes(-1)) loose(e, move, ctx);
    } else {
      if (phase === 'active' && mark && dist(e.x, e.y, mark.x, mark.y) > e.radius + mark.radius + 0.25) map.move(e, Math.cos(e.facing) * def.lunge * dt, Math.sin(e.facing) * def.lunge * dt);
      whoosh(e, def, ctx);
    }
    if (e.actionTime >= attackDuration(move)) {
      setAction(e, 'idle');
      e.cooldown = wild ? 0.25 : 0.7;
    }
    return;
  }

  if (dist(e.x, e.y, master.x, master.y) > LOST) {
    Object.assign(e, beside(master, map, 0, e.radius), { actionTime: 0, action: 'rise' });
    ctx.events.push({ type: 'rise', actorId: e.id, x: e.x, y: e.y });
    return;
  }

  // Whatever has noticed someone, the nearest to this one of those near its master.
  let mark: EnemyState | null = null;
  for (const o of state.enemies) {
    if (o.action === 'dead' || o.action === 'sunk' || hidden(o) || o.targetId === null || dist(o.x, o.y, master.x, master.y) > HUNT) continue;
    if (mark && dist(o.x, o.y, e.x, e.y) >= dist(mark.x, mark.y, e.x, e.y)) continue;
    if (map.lineOfSight(master.x, master.y, o.x, o.y) || map.lineOfSight(e.x, e.y, o.x, o.y)) mark = o;
  }
  e.targetId = mark?.id ?? null;

  const gap = dist(e.x, e.y, master.x, master.y);
  let goal: { x: number; y: number } | null = null;
  if (mark) {
    const to = Math.atan2(mark.y - e.y, mark.x - e.x);
    const off = dist(e.x, e.y, mark.x, mark.y) - mark.radius;
    if (off <= attack.reach * 0.8 && (attack.ranged ? map.clearShot(e.x, e.y, mark.x, mark.y, 0.12) : map.lineOfSight(e.x, e.y, mark.x, mark.y))) {
      e.facing = turnTowards(e.facing, to, def.turnRate * dt);
      const back = attack.ranged && off < ALOOF && e.cooldown > 0 ? wayBack(e, to + Math.PI, map) : null;
      if (back !== null) {
        walk(e, map, Math.cos(back) * speed, Math.sin(back) * speed, dt);
        return setAction(e, e.moving ? 'move' : 'idle');
      }
      e.moving = false;
      setAction(e, 'idle');
      if (e.cooldown <= 0) {
        setAction(e, 'attack');
        e.struck = [];
      }
      return;
    }
    goal = mark;
  } else if (gap > (e.action === 'move' ? HEEL : STRAYS)) goal = master;

  if (!goal) {
    e.moving = false;
    setAction(e, 'idle');
    return;
  }
  const way = approach(e, goal, ctx);
  // At its master's heels it goes at their pace, and faster the further it has to catch up.
  const pace = (mark ? speed * 1.2 : def.speed * clamp(0.5 + (gap - HEEL) * 0.95, 0.5, 1.75)) * (wild ? 1.3 : 1);
  walk(e, map, way.x * pace, way.y * pace, dt);
  e.facing = turnTowards(e.facing, Math.atan2(way.y, way.x), 9 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

/** The long dead do not lie about for ever. */
export const lingering = (e: EnemyState): boolean => e.decoyLeft !== undefined ? e.action !== 'dead' : e.action !== 'dead' || e.actionTime < LIES;
