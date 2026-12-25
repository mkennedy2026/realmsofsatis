/** What foes leave behind, picking it up, and changing what is in your hands. */
import { setAction } from './actor';
import type { CollisionMap } from './collision';
import { BASES, CHEST_OF_ARMS, SPOILS, usable, type SpoilsDef } from './data/arms';
import { DIFFICULTIES } from './data/difficulty';
import { ENEMIES } from './data/enemies';
import { kitOf, rollItem } from './items';
import { dist, nextRandom } from './math';
import type { Chest, Drop, EnemyState, Item, Order, PlayerInput, PlayerState, Rarity, SimEvent, WorldState } from './types';

/** How many things a bag holds, besides what is in your hands. */
export const BAG = 12;
/** Luck added to what a boss leaves for having found the whole of a level. */
const BOLD = 4;
/** Orders remembered while the hands are busy: enough to turn out a whole bag. */
const PATIENCE = 2 * BAG;

/** Gives an item its number in this game. */
export function enter(state: WorldState, item: Item): Item {
  return { ...item, id: state.nextItem++ };
}

/** Rolls for some things and lays them side by side. Only things that someone here can use. */
function layOut(state: WorldState, map: CollisionMap, from: { id: number; x: number; y: number }, { chance, luck, count = 1, least }: SpoilsDef, events: SimEvent[]): void {
  const dice = { rng: state.fortune };
  if (nextRandom(dice) < chance && state.players.length) {
    const users = [...new Set(state.players.map((p) => p.classId))];
    // Deeper levels and harder games pay better.
    const better = luck + (state.level - 1) * 0.5 + DIFFICULTIES[state.difficulty].luck;
    for (let i = 0; i < count; i++) {
      const item = enter(state, rollItem(users, better, dice, i ? (least === 'legendary' ? 'rare' : least) : least));
      const aside = i % 2 ? 0.7 : i ? -0.7 : 0;
      const clear = aside !== 0 && map.clearShot(from.x, from.y, from.x + aside, from.y);
      const drop: Drop = { item, x: from.x + (clear ? aside : 0), y: from.y };
      state.drops.push(drop);
      events.push({ type: 'spoils', actorId: from.id, ...drop });
    }
  }
  state.fortune = dice.rng;
}

/** What a fallen foe leaves where it fell. A boss leaves better things the more of the level has been found. */
export function leaveSpoils(state: WorldState, map: CollisionMap, foe: EnemyState, events: SimEvent[], found = 0): void {
  const base = SPOILS[foe.type];
  // The better for being an elite, or for having been hard to hit in the dark.
  const mod = map.dungeon.rooms[foe.roomId].mod;
  const more = (foe.elite ? 1.5 : 0) + (mod === 'frenzied' || mod === 'dark' ? 0.8 : 0);
  const def = more ? { ...base, luck: base.luck + more, chance: foe.elite ? 1 : base.chance } : base;
  layOut(state, map, foe, ENEMIES[foe.type].style === 'captain' ? { ...def, luck: def.luck + BOLD * found, ...(found >= 1 ? { count: 3, least: 'legendary' } : {}) } : def, events);
}

/** A chest of arms, tipped out in front of it. */
export function lootChest(state: WorldState, map: CollisionMap, chest: Chest, events: SimEvent[], least?: Rarity): void {
  layOut(state, map, { id: -1, x: chest.x, y: chest.y + 0.75 }, least ? { chance: 1, luck: 3, least } : CHEST_OF_ARMS, events);
}

/** The nearest thing lying within `reach`. */
export function dropNear(state: WorldState, x: number, y: number, reach: number): Drop | null {
  let near: Drop | null = null;
  for (const d of state.drops) {
    const gap = dist(x, y, d.x, d.y);
    if (gap < reach) [near, reach] = [d, gap];
  }
  return near;
}

export function pickUp(p: PlayerState, drop: Drop, state: WorldState, events: SimEvent[]): void {
  if (p.bag.length >= BAG) {
    events.push({ type: 'denied', actorId: p.id, why: 'bag' });
    return;
  }
  state.drops = state.drops.filter((d) => d !== drop);
  p.bag.push(drop.item);
  events.push({ type: 'taken', actorId: p.id, ...drop });
}

/** Puts an item in the hand it is made for. What was there goes into the bag. */
function equip(p: PlayerState, item: Item): void {
  const { slot } = BASES[item.base];
  const before = kitOf(p);
  p.bag = p.bag.map((i) => (i === item ? p.gear[slot] : i));
  p.gear = { ...p.gear, [slot]: item };
  const after = kitOf(p);
  // Whatever the boons have added stays added. More health is room for more, not healing.
  p.maxHp += after.maxHp - before.maxHp;
  p.hp = Math.min(p.hp, p.maxHp);
  p.maxStamina += after.maxStamina - before.maxStamina;
  p.stamina = Math.min(p.stamina, p.maxStamina);
  p.skillRest = Math.min(p.skillRest, after.skill?.rest ?? 0);
}

const same = (a: Order, b: Order) => a.act === b.act && a.item === b.item;
/** What is in their hands counts: by the time an order is carried out it may be in the bag. */
const owns = (p: PlayerState, id: number) => [p.gear.weapon, p.gear.offhand, ...p.bag].some((i) => i.id === id);

/** The part of a player's input that is about their bag. A swing or a roll is finished first. */
export function mindBag(p: PlayerState, input: PlayerInput, state: WorldState, events: SimEvent[]): void {
  const { order } = input;
  if (order && p.orders.length < PATIENCE && !p.orders.some((o) => same(o, order)) && owns(p, order.item)) p.orders.push(order);
  if (!p.orders.length || (p.action !== 'idle' && p.action !== 'move' && p.action !== 'block')) return;
  for (const { act, item: id } of p.orders) {
    const item = p.bag.find((i) => i.id === id);
    if (!item) continue;
    if (act === 'drop') {
      p.bag = p.bag.filter((i) => i !== item);
      state.drops.push({ item, x: p.x, y: p.y });
      events.push({ type: 'discarded', actorId: p.id, item, x: p.x, y: p.y });
    } else if (usable(item.base, p.classId)) {
      setAction(p, 'idle'); // the shield comes down while you change hands
      equip(p, item);
      events.push({ type: 'equipped', actorId: p.id, item, x: p.x, y: p.y });
    }
  }
  p.orders = [];
}
