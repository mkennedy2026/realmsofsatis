/**
 * The warlock's bound dead. They are skeletons like any other, but they walk at their
 * master's side, go for whatever has noticed the party, and draw its blows.
 */
import { setAction, walk } from './actor';
import { attackDuration, attackPhase, hidden } from './combat';
import { ENEMIES } from './data/enemies';
import { dist, turnTowards } from './math';
import { RISE_TIME, approach, whoosh, type AiContext } from './senses';
import type { Entity, EnemyState, PlayerState } from './types';

/** How many one warlock can hold. */
export const MOST = 2;
export const BOUND_HEALTH = 55;
export const GRAVEBOUND = 1.5;
/** How far from their master a foe may be for a servant to go after it. */
const HUNT = 8;
/** Left this far behind, it comes up again beside them. */
const LOST = 11;
/** Seconds its bones lie before they are gone. */
const LIES = 2;

/** Anyone on the players' side: a player, or something bound to one. */
export const friend = (e: Entity): boolean => e.kind === 'player' || e.owner !== undefined;

export const mostFor = (p: PlayerState): number => MOST + (p.boons.includes('legion') ? 1 : 0);

function crumble(e: EnemyState): void {
  e.hp = 0;
  setAction(e, 'dead');
  e.moving = false;
}

/** A free spot near someone, ahead of them if there is one. */
export function beside(p: PlayerState, map: AiContext['map'], turn = 0): { x: number; y: number } {
  for (const off of [turn, turn + 1.6, turn - 1.6, turn + 3.1]) {
    const [x, y] = [p.x + Math.cos(p.facing + off) * 1.1, p.y + Math.sin(p.facing + off) * 1.1];
    if (map.isFree(x, y, 0.3) && map.lineOfSight(p.x, p.y, x, y)) return { x, y };
  }
  return { x: p.x, y: p.y };
}

export function updateServant(e: EnemyState, ctx: AiContext): void {
  const { dt, state, map } = ctx;
  const def = ENEMIES[e.type];
  e.actionTime += dt;
  if (e.action === 'dead') return;
  const master = state.players.find((p) => p.id === e.owner);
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
    const move = def.attack;
    const { phase } = attackPhase(move, e.actionTime);
    const mark = state.enemies.find((o) => o.id === e.targetId);
    if (mark && phase === 'windup') e.facing = turnTowards(e.facing, Math.atan2(mark.y - e.y, mark.x - e.x), def.turnRate * dt);
    if (phase === 'active' && mark && dist(e.x, e.y, mark.x, mark.y) > e.radius + mark.radius + 0.25) map.move(e, Math.cos(e.facing) * def.lunge * dt, Math.sin(e.facing) * def.lunge * dt);
    whoosh(e, def, ctx);
    if (e.actionTime >= attackDuration(move)) {
      setAction(e, 'idle');
      e.cooldown = 0.7;
    }
    return;
  }

  if (dist(e.x, e.y, master.x, master.y) > LOST) {
    Object.assign(e, beside(master, map), { actionTime: 0, action: 'rise' });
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

  let goal: { x: number; y: number } | null = null;
  if (mark) {
    const to = Math.atan2(mark.y - e.y, mark.x - e.x);
    if (dist(e.x, e.y, mark.x, mark.y) - mark.radius <= def.attack.reach * 0.8 && map.lineOfSight(e.x, e.y, mark.x, mark.y)) {
      e.facing = turnTowards(e.facing, to, def.turnRate * dt);
      e.moving = false;
      setAction(e, 'idle');
      if (e.cooldown <= 0) {
        setAction(e, 'attack');
        e.struck = [];
      }
      return;
    }
    goal = mark;
  } else if (dist(e.x, e.y, master.x, master.y) > 1.9) goal = master;

  if (!goal) {
    e.moving = false;
    setAction(e, 'idle');
    return;
  }
  const way = approach(e, goal, ctx);
  // Fast enough to keep up with whoever it follows.
  const pace = mark ? def.speed * 1.2 : def.speed * 1.55;
  walk(e, map, way.x * pace, way.y * pace, dt);
  e.facing = turnTowards(e.facing, Math.atan2(way.y, way.x), 9 * dt);
  setAction(e, e.moving ? 'move' : 'idle');
}

/** The long dead do not lie about for ever. */
export const lingering = (e: EnemyState): boolean => e.action !== 'dead' || e.actionTime < LIES;
