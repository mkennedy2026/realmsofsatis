/** Whatever is used, bought or read, apart from chests and doors: relics, wares, altars, fountains, tablets and the trades of the camp. */
import { roomForFlask } from './phials';
import { BOONS } from './data/boons';
import { HANDLED, handles } from './puzzles';
import { ALTAR_TOLL, PRICES } from './data/coins';
import type { Dungeon, ThingKind } from './dungeon/types';
import { BAG, enter } from './gear';
import { rollItem } from './items';
import { dist } from './math';
import { choices, offer, take } from './offers';
import { isValve, valveReady } from './valves';
import type { Item, PlayerState, SimEvent, Thing, Ware, WorldState } from './types';

/** How much of the floor each takes up. The rest can be walked over. A block fills its tile: see updateOpenings. */
export const GIRTH: Partial<Record<ThingKind, number>> = { ware: 0.34, altar: 0.55, fountain: 0.7, lamp: 0.34, bell: 0.3, tablet: 0.34, station: 0.5, mirror: 0.3, lens: 0.35, eye: 0.35, lever: 0.25, statue: 0.4, ossuary: 0.62, hearth: 0.34 };
/** The least anyone may be left with by an altar. */
const LEAST_BLOOD = 30;

export function thing(state: WorldState, kind: ThingKind, x: number, y: number, roomId: number, mark = 0): Thing {
  return { id: state.nextId++, kind, x, y, roomId, on: false, left: 0, mark, used: [], ware: null, push: 0, of: -1 };
}

export const placeThings = (d: Dungeon, state: WorldState): Thing[] =>
  d.things.map((t) => ({ ...thing(state, t.kind, t.x, t.y, t.roomId, t.mark), on: t.on ?? false, of: t.of ?? d.puzzles.find((p) => p.roomId === t.roomId)?.id ?? -1 }));

/** A power, there for everyone to choose one of their own. */
export function leaveRelic(state: WorldState, x: number, y: number, roomId: number, events: SimEvent[]): void {
  state.things.push(thing(state, 'relic', x, y, roomId));
  events.push({ type: 'relic', x, y });
}

/** Whether the run has started, after which there is no more trading in the camp. */
export const begun = (state: WorldState): boolean => state.rooms.some((r) => r.id > 0 && r.entered);

/** Whether there is anything here for this player. */
export function usable(t: Thing, p: PlayerState, state: WorldState): boolean {
  if (t.kind === 'relic' || t.kind === 'altar' || t.kind === 'fountain') return !t.used.includes(p.id);
  if (isValve(t)) return valveReady(t, state);
  if (HANDLED.has(t.kind)) return handles(t, state);
  // Only one can be carried, and there is only the one to find.
  if (t.kind === 'revival') return true;
  return t.kind === 'ware' ? t.ware !== null : t.kind === 'station' ? !begun(state) : t.kind === 'tablet';
}

/** Sets out the merchant's wares, now that it is known who is coming. */
export function stock(state: WorldState, roomId: number): void {
  const spots = state.things.filter((t) => t.kind === 'ware' && t.roomId === roomId && !t.used.length);
  const buyers = state.players.filter((p) => p.action !== 'dead');
  if (!buyers.length) return;
  const [first] = buyers;
  const dice = { rng: state.fortune };
  const item = (): Ware => {
    const made: Item = enter(state, rollItem([...new Set(buyers.map((p) => p.classId))], 2.5, dice, 'uncommon'));
    return { kind: 'item', item: made, price: PRICES.item[made.rarity] };
  };
  const boon = (kind: 'gift' | 'power'): Ware => {
    const [id] = choices(first, kind, state);
    return id ? { kind: 'boon', id, price: PRICES[kind] } : { kind: 'flask', price: PRICES.flask };
  };
  for (const t of spots) {
    t.used = [-1]; // set out once, and not again
    if (t.mark === 0) t.ware = { kind: 'flask', price: PRICES.flask };
    else if (t.mark === 1) t.ware = item();
    else if (t.mark === 2) t.ware = boon('gift');
    else if (buyers.some((p) => p.perks.includes('ware'))) t.ware = boon('power');
  }
  state.fortune = dice.rng;
}

function buy(t: Thing, p: PlayerState, events: SimEvent[]): void {
  const ware = t.ware!;
  const no = (why: 'coins' | 'bag' | 'whole' | 'flasks') => events.push({ type: 'denied', actorId: p.id, why });
  if (ware.kind === 'boon' && p.boons.includes(ware.id)) return void no('whole');
  if (p.coins < ware.price) return void no('coins');
  if (ware.kind === 'item' && p.bag.length >= BAG) return void no('bag');
  if (ware.kind === 'flask' && !roomForFlask(p)) return void no('flasks');
  p.coins -= ware.price;
  t.ware = null;
  if (ware.kind === 'flask') p.flasks++;
  else if (ware.kind === 'boon') take(p, ware.id);
  else p.bag.push(ware.item);
  events.push({ type: 'bought', actorId: p.id, thing: t.id, ware });
}

export const tollOf = (p: PlayerState): number => Math.round((p.maxHp + p.toll) * ALTAR_TOLL);

export function useThing(t: Thing, p: PlayerState, state: WorldState, d: Dungeon, events: SimEvent[]): void {
  const no = (why: 'blood' | 'whole') => events.push({ type: 'denied', actorId: p.id, why });
  if (t.kind === 'ware') return buy(t, p, events);
  if (t.kind === 'revival') {
    state.stones++;
    state.things = state.things.filter((o) => o !== t);
    return void events.push({ type: 'stone', actorId: p.id });
  }
  if (t.kind === 'station') return void events.push({ type: 'station', actorId: p.id, mark: t.mark });
  if (t.kind === 'tablet') {
    const puzzle = d.puzzles[t.mark];
    state.puzzles[puzzle.id].known = true;
    return void events.push({ type: 'tablet', actorId: p.id, puzzle: puzzle.id });
  }
  if (t.kind === 'fountain') {
    if (p.hp >= p.maxHp) return void no('whole');
    const amount = p.maxHp - p.hp;
    p.hp = p.maxHp;
    events.push({ type: 'drank', actorId: p.id, x: t.x, y: t.y }, { type: 'heal', actorId: p.id, amount });
  } else if (t.kind === 'altar') {
    const toll = tollOf(p);
    if (p.maxHp - toll < LEAST_BLOOD) return void no('blood');
    p.toll += toll;
    p.maxHp -= toll;
    p.hp = Math.min(p.hp, p.maxHp);
    events.push({ type: 'bled', actorId: p.id, amount: toll });
    offer(p, 'power', state, events);
  } else if (t.kind === 'relic') offer(p, 'power', state, events);
  else return;
  t.used.push(p.id);
}

/** A relic is gone once everyone has had what it offers. */
export function clearRelics(state: WorldState): void {
  if (!state.things.some((t) => t.kind === 'relic' && t.used.length)) return;
  state.things = state.things.filter((t) => t.kind !== 'relic' || state.players.some((p) => !t.used.includes(p.id)));
}

/** The nearest thing within `reach` of someone that has anything for them. */
export function thingNear(state: WorldState, p: PlayerState, reach: number): { t: Thing; gap: number } | null {
  let best: { t: Thing; gap: number } | null = null;
  for (const t of state.things) {
    const gap = dist(p.x, p.y, t.x, t.y) - (GIRTH[t.kind] ?? 0);
    if (gap < (best?.gap ?? reach) && usable(t, p, state)) best = { t, gap };
  }
  return best;
}

export const wareName = (ware: Ware): string => (ware.kind === 'item' ? ware.item.name : ware.kind === 'boon' ? BOONS[ware.id].name : 'A full flask');
