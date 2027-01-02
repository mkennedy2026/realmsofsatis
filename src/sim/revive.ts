/**
 * Bringing a fallen companion back. Anyone can do it by standing over them doing nothing else for
 * a few seconds: a blow taken starts it over, and moving, striking or letting go loses it. The
 * revival stone of the level, or a paladin's rite, makes it quick.
 */
import { dist, nextRandom } from './math';
import type { CollisionMap } from './collision';
import type { Dungeon } from './dungeon/types';
import { thing } from './things';
import type { PlayerInput, PlayerState, SimEvent, WorldState } from './types';

/** Seconds of holding still over someone to bring them back with nothing. */
export const RAISE_TIME = 4;
/** The same with a revival stone, or the rite. */
export const QUICK_TIME = 0.4;
/** Seconds before a paladin's rite can be used again. */
export const RITE_REST = 180;
const RITE_REACH = 1.3;
/** Of their health, what someone gets up with. */
const RISEN = 0.35;

export function miracleTarget(p: PlayerState, state: WorldState, map: CollisionMap, reach: number): PlayerState | undefined {
  return fallenWithin(p, state, map, reach)[0];
}

/** Every one of the fallen a paladin's hands can reach, the nearest first. */
export function fallenWithin(p: PlayerState, state: WorldState, map: CollisionMap, reach: number): PlayerState[] {
  return state.players.filter((o) => o !== p && o.action === 'dead' && dist(p.x, p.y, o.x, o.y) <= reach && map.lineOfSight(p.x, p.y, o.x, o.y))
    .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y) || a.id - b.id);
}

export function raiseByPrayer(target: PlayerState, fraction: number, events: SimEvent[]): void {
  Object.assign(target, { action: 'idle', actionTime: 0, staggerFor: 0, kx: 0, ky: 0, hp: Math.max(1, Math.round(target.maxHp * fraction)), stamina: target.maxStamina });
  events.push({ type: 'raised', actorId: target.id, x: target.x, y: target.y });
}
/** What each companion past the first adds to every foe's health, as a share of what one alone would face. */
export const PER_ALLY = 0.9;
/** The same for how hard they hit. */
export const MIGHT_PER_ALLY = 0.12;

export const partyHealth = (party: number): number => 1 + PER_ALLY * (Math.max(1, party) - 1);
export const partyMight = (party: number): number => 1 + MIGHT_PER_ALLY * (Math.max(1, party) - 1);

/** What this player could bring someone back quickly with, the rite first since it costs the party nothing. */
export function means(p: PlayerState, state: WorldState): 'rite' | 'stone' | null {
  if (p.classId === 'paladin' && p.perks.includes('rite') && p.riteRest <= 0) return 'rite';
  return state.stones > 0 ? 'stone' : null;
}

/** Seconds of holding still it takes this player to bring someone back. */
export function raiseNeeds(p: PlayerState, state: WorldState): number {
  const method = means(p, state);
  return method === 'stone' ? 0 : method === 'rite' ? QUICK_TIME : RAISE_TIME;
}

/** The nearest of the fallen within reach. */
export function fallenNear(state: WorldState, p: PlayerState): PlayerState | null {
  let best: PlayerState | null = null;
  let gap = RITE_REACH;
  for (const o of state.players) {
    if (o === p || o.action !== 'dead') continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < gap) [best, gap] = [o, d];
  }
  return best;
}

/** One tick of it. True if the use key is spoken for, and is not to open or take anything as well. */
export function raiseFallen(p: PlayerState, input: PlayerInput, state: WorldState, events: SimEvent[], dt: number): boolean {
  p.riteRest = Math.max(0, p.riteRest - dt);
  const target = p.action === 'dead' ? null : fallenNear(state, p);
  if (!target || !input.use) {
    p.raising = null;
    return false;
  }
  const steady = p.action === 'idle' && Math.hypot(input.moveX, input.moveY) < 0.2 && !input.attack && !input.block && !input.dodge && !input.drink;
  if (!steady) {
    p.raising = null;
    return true;
  }
  if (p.raising?.id !== target.id || p.hp < p.raising.hp) p.raising = { id: target.id, time: 0, hp: p.hp };
  p.raising.time += dt;
  p.raising.hp = p.hp;
  if (p.raising.time < raiseNeeds(p, state) - 1e-9) return true;
  p.raising = null;
  const with_ = means(p, state);
  if (with_ === 'rite') p.riteRest = RITE_REST;
  else if (with_ === 'stone') state.stones--;
  Object.assign(target, { action: 'idle', actionTime: 0, staggerFor: 0, kx: 0, ky: 0, hp: Math.round(target.maxHp * RISEN), stamina: target.maxStamina });
  events.push({ type: 'revived', actorId: target.id, by: p.id });
  return true;
}

/**
 * Sets the level's revival stone down somewhere worth looking: where a chest might have stood and
 * does not, or else beside one, and never where the run begins.
 */
export function placeStone(d: Dungeon, state: WorldState): void {
  const away = d.chestSpots.filter((s) => s.roomId > 0 && !d.forks.some((f) => f.includes(s.roomId)));
  const empty = away.filter((s) => !state.chests.some((c) => dist(c.x, c.y, s.x, s.y) < 0.5));
  const spots = empty.length ? empty : away.map((s) => ({ ...s, y: s.y + 0.95 }));
  if (!spots.length) return;
  const dice = { rng: state.fortune };
  const at = spots[Math.floor(nextRandom(dice) * spots.length)];
  state.fortune = dice.rng;
  state.things.push(thing(state, 'revival', at.x, at.y, at.roomId));
}
