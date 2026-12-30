/** Chests, boons, notes, things on the floor, the key and the things it opens. */
import type { CollisionMap } from './collision';
import { CHEST_COINS, CURSED_COINS, ELITE_PURSE, PURSE } from './data/coins';
import { CURSED_FOR, CURSE_IDS } from './data/hazards';
import { BAG, dropNear, lairBoss, lootChest, pickUp } from './gear';
import { knows } from './build';
import { leavePhial, sharePhial } from './phials';
import { kitOf } from './items';
import type { Barrier, ChestSpot, Dungeon, NoteSpot, PuzzleSpot, Prop } from './dungeon/types';
import { angleDiff, clamp, dist, nextRandom, type Vec } from './math';
import { decide, owe, settle } from './offers';
import { HANDLED, handle, soundNear } from './puzzles';
import { GIRTH, clearRelics, leaveRelic, thingNear, useThing } from './things';
import { isValve, pullValve } from './valves';
import type { Chest, Drop, EnemyState, EnemyTypeId, PlayerInput, PlayerState, RoomState, SimEvent, Thing, WorldState } from './types';

/** Pieces the captain's key was broken into. */
export const FRAGMENTS = 3;
/** Of the chests that hold no piece of the key, the share that are mimics, and the share of the rest that hold arms rather than a boon. */
const MIMICS = 0.25;
const ARMS = 0.5;
/** Of the same chests, the share that are cursed, once there are enough of them. */
const CURSED = 0.2;
/** How many plain chests in a level give a gift. */
export const GIFT_CHESTS = 2;
const CHEST_RADIUS = 0.42;
/** How far your hand reaches past the thing's own edge. */
const REACH = 1.15;

export interface LootContext {
  state: WorldState;
  map: CollisionMap;
  events: SimEvent[];
  /** Turns a chest that is not a chest into a foe. */
  wake(chest: Chest): void;
  /** Whatever comes of a wrong answer. */
  disturb?(spot: PuzzleSpot): void;
  /** Brings something up out of the floor. */
  raise?(type: EnemyTypeId, x: number, y: number, roomId: number): void;
}

function shuffled<T>(list: readonly T[], rng: { rng: number }): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(rng) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Decides what stands where this time: three fragments in three different rooms, and then treasure, arms and mimics. */
export function placeChests(d: Dungeon, rng: { rng: number }): Chest[] {
  const chests: Chest[] = [];
  const put = (at: ChestSpot, kind: Chest['kind']) => chests.push({ id: chests.length, x: at.x, y: at.y, roomId: at.roomId, kind, open: false, curse: kind === 'cursed' ? CURSE_IDS[Math.floor(nextRandom(rng) * CURSE_IDS.length)] : null });
  const of = (use: ChestSpot['use']) => shuffled(d.chestSpots.filter((s) => s.use === use), rng);
  const marked = of('key');
  const spots = of('any');
  const rooms = new Set<number>();
  const rest = (marked.length ? marked : spots).filter((s) => {
    if (rooms.size >= FRAGMENTS || rooms.has(s.roomId)) return true;
    rooms.add(s.roomId);
    put(s, 'fragment');
    return false;
  });
  if (marked.length) rest.push(...spots);
  const mimics = rest.length ? Math.max(1, Math.floor(rest.length * MIMICS)) : 0;
  const cursed = Math.floor(rest.length * CURSED);
  const plain = mimics + cursed;
  const arms = Math.floor((rest.length - plain) * ARMS * 0.9);
  rest.forEach((s, i) => put(s, i < mimics ? 'mimic' : i < plain ? 'cursed' : i < plain + arms ? 'arms' : 'loot'));
  for (const kind of ['power', 'arms'] as const) for (const s of of(kind)) put(s, kind);
  // What is behind bars or behind a wall is always worth the trouble.
  for (const use of ['prize', 'secret'] as const) of(use).forEach((s, i) => put(s, i % 2 ? 'arms' : 'loot'));
  return chests;
}

/** How many of the rooms anyone could find have been found. Secret ones are not counted, or they would not be secret. */
export function explored(state: WorldState, d: Dungeon): { found: number; all: number } {
  // Nor is the vault that shut because the other was chosen.
  const known = state.rooms.filter((r) => !d.secretRooms.includes(r.id) && (r.entered || !r.shut));
  return { found: known.filter((r) => r.entered).length, all: known.length };
}

/** The same per-door rule drives collision and the rendered bars. */
export function barsDown(room: RoomState, id: number): boolean {
  return room.locked && (!room.admitting || id !== room.entranceDoor);
}

/** Tells the map which doors stand and where the chests are. Call it whenever either changes. */
export function updateOpenings(state: WorldState, map: CollisionMap): void {
  const { width, barriers } = map.dungeon;
  const closed: number[] = [];
  for (const b of barriers) {
    if (b.kind === 'bars' ? !barsDown(state.rooms[b.roomId!], b.id) : state.opened.includes(b.id)) continue;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * width + x);
  }
  for (const t of state.things) if (t.kind === 'block') closed.push(Math.floor(t.y) * width + Math.floor(t.x));
  const solid = state.things.flatMap((t) => (GIRTH[t.kind] ? [{ x: t.x, y: t.y, r: GIRTH[t.kind]! }] : []));
  map.setOpenings(closed, [...state.chests.map((c) => ({ x: c.x, y: c.y, r: CHEST_RADIUS })), ...solid], state.smashed);
}

/** Of the barrels and boxes broken, the share with something inside: coins as often as a flask. */
const STOWED = 0.2;
/** Of the plain chests with nothing but coin in them, the share with a flask as well. */
const CHEST_FLASK = 0.35;
const BREAKS: Partial<Record<Prop['kind'], number>> = { barrel: 0.34, crate: 0.42 };

/** Breaks every barrel and box that `met` says was met. */
function smash(met: (x: number, y: number, r: number) => boolean, by: number, ctx: LootContext): void {
  const { state, events } = ctx;
  ctx.map.dungeon.props.forEach((prop, i) => {
    const r = BREAKS[prop.kind];
    if (r === undefined || state.smashed.includes(i) || !met(prop.x, prop.y, r)) return;
    state.smashed.push(i);
    const dice = { rng: state.fortune };
    const found = nextRandom(dice) >= STOWED ? null : nextRandom(dice) < 0.5 ? 'coins' : 'flask';
    const coins = found === 'coins' ? 5 + Math.floor(nextRandom(dice) * 6) : 0;
    state.fortune = dice.rng;
    events.push({ type: 'smashed', actorId: by, prop: i, x: prop.x, y: prop.y, found });
    if (coins) payOne(state, coins, prop, events, by);
    if (found === 'flask') leavePhial(state, prop.x, prop.y);
    updateOpenings(state, ctx.map);
  });
}

export function distanceTo(b: Barrier, x: number, y: number): number {
  return dist(x, y, clamp(x, b.x0, b.x1 + 1), clamp(y, b.y0, b.y1 + 1));
}

/**
 * What a player standing here would open, take or read. Whatever lies nearer than the chest comes first; a note gives way
 * to everything. With a full bag there is no taking anything, so then the chest comes first.
 */
export function inReach(state: WorldState, d: Dungeon, p: PlayerState): { chest: Chest } | { gate: Barrier } | { drop: Drop } | { note: NoteSpot } | { thing: Thing } | null {
  const { x, y } = p;
  const full = p.bag.length >= BAG;
  let chest: Chest | null = null;
  let best = REACH + CHEST_RADIUS;
  for (const c of state.chests) {
    const gap = dist(x, y, c.x, c.y);
    if (!c.open && gap < best) [chest, best] = [c, gap];
  }
  const near = thingNear(state, p, chest ? Math.max(0, best - CHEST_RADIUS) : REACH);
  const nearest = near ? Math.max(0, near.gap) : chest ? Math.max(0, best - CHEST_RADIUS) : REACH;
  const drop = full && (chest || near) ? null : dropNear(state, p, nearest);
  if (drop) return { drop };
  if (near) return { thing: near.t };
  if (chest) return { chest };
  const gate = d.barriers.find((b) => b.kind === 'gate' && !state.opened.includes(b.id) && distanceTo(b, x, y) < REACH + 0.2);
  if (gate) return { gate };
  const note = d.notes.find((n) => dist(x, y, n.x, n.y) < REACH);
  return note ? { note } : null;
}

export function guarded(state: WorldState, chest: Chest): boolean {
  return state.enemies.some((e) => e.roomId === chest.roomId && e.action !== 'dead');
}

/** Why a chest will not open yet, or ever, if there is a reason. */
export function heldShut(state: WorldState, d: Dungeon, chest: Chest): 'shut' | 'sealed' | 'foes' | null {
  if (state.rooms[chest.roomId].shut) return 'shut';
  if (guarded(state, chest)) return 'foes';
  return d.puzzles.some((p) => p.roomId === chest.roomId && !state.puzzles[p.id].solved) ? 'sealed' : null;
}

/** Coins for everyone still on their feet. */
function payParty(state: WorldState, amount: number, from: Vec, events: SimEvent[]): void {
  for (const p of state.players) if (p.action !== 'dead') p.coins += amount;
  events.push({ type: 'coins', actorId: -1, amount, x: from.x, y: from.y });
}

/** Credit the killer or breaker, including a servant's master. Unclaimed purses go to the nearest survivor. */
function payOne(state: WorldState, amount: number, from: Vec, events: SimEvent[], by: number): void {
  const up = state.players.filter((p) => p.action !== 'dead');
  const gap = (p: PlayerState) => dist(p.x, p.y, from.x, from.y);
  const owner = state.servants.find((e) => e.id === by)?.owner ?? by;
  const who = up.find((p) => p.id === owner) ?? up.sort((a, b) => gap(a) - gap(b))[0];
  if (!who) return;
  who.coins += amount;
  events.push({ type: 'coins', actorId: who.id, amount, x: from.x, y: from.y });
}

/** What a fallen foe had on it. */
export function rob(state: WorldState, d: Dungeon, foe: EnemyState, events: SimEvent[], by: number): void {
  const amount = PURSE[foe.type] * (foe.elite ? ELITE_PURSE : 1) * (d.rooms[foe.roomId].mod === 'gilded' ? 3 : 1);
  if (lairBoss(d, foe)) payParty(state, amount, foe, events);
  else payOne(state, amount, foe, events, by);
}

function openBarrier(b: Barrier, ctx: LootContext): void {
  ctx.state.opened.push(b.id);
  updateOpenings(ctx.state, ctx.map);
  ctx.events.push({ type: 'barrierOpened', id: b.id, kind: b.kind, x: (b.x0 + b.x1 + 1) / 2, y: b.y1 + 1 });
}

function wakeMimic(chest: Chest, ctx: LootContext): void {
  ctx.state.chests = ctx.state.chests.filter((c) => c !== chest);
  updateOpenings(ctx.state, ctx.map);
  ctx.wake(chest);
}

/** The part of a player's input that is about opening things. */
export function useThings(p: PlayerState, input: PlayerInput, ctx: LootContext): void {
  const { state, events, map } = ctx;
  const pressed = input.use && !p.useHeld;
  p.useHeld = input.use;
  if (p.action === 'dead') return;

  decide(p, input.choose, state, events);
  settle(p, state, events);
  if (!pressed || p.offer) return;

  const found = inReach(state, map.dungeon, p);
  if (!found) return;
  if ('thing' in found) {
    if (isValve(found.thing)) return pullValve(found.thing, p, state, events);
    if (HANDLED.has(found.thing.kind)) return handle(found.thing, p, ctx);
    useThing(found.thing, p, state, map.dungeon, events);
    return clearRelics(state);
  }
  if ('note' in found) {
    const { id } = found.note;
    const fresh = !state.read.includes(id);
    if (fresh) state.read.push(id);
    events.push({ type: 'note', actorId: p.id, id, fresh });
    return;
  }
  if ('drop' in found) return pickUp(p, found.drop, state, events);
  if ('gate' in found) {
    if (state.fragments < FRAGMENTS) events.push({ type: 'denied', actorId: p.id, why: 'fragments' });
    else openBarrier(found.gate, ctx);
    return;
  }

  const { chest } = found;
  const why = heldShut(state, map.dungeon, chest) ?? (chest.kind === 'cursed' && p.curse ? 'cursed' : null);
  if (why) {
    events.push({ type: 'denied', actorId: p.id, why });
    return;
  }
  if (chest.kind === 'mimic') return wakeMimic(chest, ctx);
  chest.open = true;
  events.push({ type: 'chestOpened', chestId: chest.id, kind: chest.kind, x: chest.x, y: chest.y });
  payParty(state, chest.kind === 'cursed' ? CURSED_COINS : CHEST_COINS, chest, events);
  for (const pair of map.dungeon.forks) if (pair.includes(chest.roomId)) state.rooms[pair[0] === chest.roomId ? pair[1] : pair[0]].shut = true;
  if (chest.kind === 'fragment') {
    state.fragments++;
    events.push({ type: 'fragment', count: state.fragments });
    return;
  }
  if (chest.kind === 'cursed') {
    p.curse = { id: chest.curse!, rooms: CURSED_FOR };
    events.push({ type: 'cursed', actorId: p.id, id: chest.curse! });
    lootChest(state, map, chest, events, 'rare');
  } else if (chest.kind === 'arms') lootChest(state, map, chest, events);
  if (chest.kind === 'power' || chest.kind === 'cursed') leaveRelic(state, chest.x, chest.y + 0.9, chest.roomId, events);
  if (chest.kind === 'loot') {
    // Only the first couple of plain chests opened hold a gift: the rest are coin. There are five levels to get through.
    if (state.chests.filter((c) => c.kind === 'loot' && c.open).length <= GIFT_CHESTS) for (const each of state.players) owe(each, 'gift', state, events);
    else {
      payParty(state, CHEST_COINS, chest, events);
      const dice = { rng: state.fortune };
      if (nextRandom(dice) < CHEST_FLASK) sharePhial(state, chest.x, chest.y + 0.8, events);
      state.fortune = dice.rng;
    }
  }
}

/** What else a blade meets: a mimic pretending, or a cracked wall. */
export function strikeThings(p: PlayerState, reach: number, arc: number, ctx: LootContext): void {
  soundNear(p.x, p.y, reach, ctx, { facing: p.facing, width: arc }, p.id);
  const facing = (x: number, y: number, slack: number) => Math.abs(angleDiff(Math.atan2(y - p.y, x - p.x), p.facing)) < arc / 2 + slack;
  smash((x, y, r) => dist(p.x, p.y, x, y) - r <= reach && facing(x, y, 0.3), p.id, ctx);
  for (const c of [...ctx.state.chests]) {
    if (c.kind === 'mimic' && dist(p.x, p.y, c.x, c.y) - CHEST_RADIUS <= reach && facing(c.x, c.y, 0.3)) wakeMimic(c, ctx);
  }
  for (const b of ctx.map.dungeon.barriers) {
    if (b.kind !== 'cracked' || ctx.state.opened.includes(b.id)) continue;
    const x = clamp(p.x, b.x0, b.x1 + 1);
    const y = clamp(p.y, b.y0, b.y1 + 1);
    if (dist(p.x, p.y, x, y) > reach || !facing(x, y, 0.2)) continue;
    if (p.heavy) openBarrier(b, ctx);
    else ctx.events.push({ type: 'wallHit', x, y });
  }
}

/** What a flying thing passes through of the barrels and boxes. */
export const pierce = (x: number, y: number, by: number, ctx: LootContext): void => smash((px, py, r) => dist(x, y, px, py) <= r + 0.12, by, ctx);

/** The same for things that fly: whatever is within `r` of where one came down. True if it met a chest that was not one. */
export function strikeSpot(x: number, y: number, r: number, heavy: boolean, ctx: LootContext, by = -1): boolean {
  if (r > 0.2) {
    soundNear(x, y, r, ctx);
    smash((px, py, pr) => dist(x, y, px, py) <= r + pr, by, ctx);
  }
  const mimic = ctx.state.chests.find((c) => c.kind === 'mimic' && dist(x, y, c.x, c.y) <= r + CHEST_RADIUS);
  if (mimic) wakeMimic(mimic, ctx);
  for (const b of ctx.map.dungeon.barriers) {
    if (b.kind !== 'cracked' || ctx.state.opened.includes(b.id) || distanceTo(b, x, y) > r + 0.5) continue;
    if (heavy) openBarrier(b, ctx);
    else ctx.events.push({ type: 'wallHit', x, y });
  }
  return mimic !== undefined;
}

export const rollCost = (p: PlayerState): number => kitOf(p).roll.stamina * (p.boons.includes('boots') ? 0.8 : 1) * (p.hp < p.maxHp / 3 && knows(p, 'w_last') ? 0.5 : 1);
export const flaskHeal = (p: PlayerState): number => kitOf(p).flask.heal * (p.boons.includes('brew') ? 1.25 : 1) * (p.curse?.id === 'thirst' ? 0.5 : 1);
