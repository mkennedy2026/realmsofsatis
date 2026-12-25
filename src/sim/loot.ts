/** Chests, boons, notes, things on the floor, the key and the things it opens. */
import type { CollisionMap } from './collision';
import { CLASSES } from './data/classes';
import { BOON_IDS, type BoonId } from './data/boons';
import { dropNear, pickUp } from './gear';
import { kitOf } from './items';
import type { Barrier, ChestSpot, Dungeon, NoteSpot } from './dungeon/types';
import { angleDiff, clamp, dist, nextRandom } from './math';
import type { Chest, Drop, PlayerInput, PlayerState, SimEvent, WorldState } from './types';

/** Pieces the captain's key was broken into. */
export const FRAGMENTS = 3;
/** Treasure chests among the ordinary spots; whatever is left over is a mimic. */
const TREASURE = 2;
const CHEST_RADIUS = 0.42;
/** How far your hand reaches past the thing's own edge. */
const REACH = 1.15;

export interface LootContext {
  state: WorldState;
  map: CollisionMap;
  events: SimEvent[];
  /** Turns a chest that is not a chest into a foe. */
  wake(chest: Chest): void;
}

function shuffled<T>(list: readonly T[], rng: { rng: number }): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(rng) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Decides what stands where this time: three fragments in three different rooms, two treasures and a mimic. */
export function placeChests(d: Dungeon, rng: { rng: number }): Chest[] {
  const chests: Chest[] = [];
  const put = (at: ChestSpot, kind: Chest['kind']) => chests.push({ id: chests.length, x: at.x, y: at.y, roomId: at.roomId, kind, open: false });
  const spots = shuffled(d.chestSpots.filter((s) => s.use === 'any'), rng);
  const rooms = new Set<number>();
  const rest = spots.filter((s) => {
    if (rooms.size >= FRAGMENTS || rooms.has(s.roomId)) return true;
    rooms.add(s.roomId);
    put(s, 'fragment');
    return false;
  });
  rest.slice(0, TREASURE).forEach((s) => put(s, 'loot'));
  rest.slice(TREASURE, TREASURE + 1).forEach((s) => put(s, 'mimic'));
  for (const s of d.chestSpots) if (s.use === 'secret') put(s, 'loot');
  return chests;
}

/** Tells the map which doors stand and where the chests are. Call it whenever either changes. */
export function updateOpenings(state: WorldState, map: CollisionMap): void {
  const { width, barriers } = map.dungeon;
  const closed: number[] = [];
  for (const b of barriers) {
    if (state.opened.includes(b.id)) continue;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * width + x);
  }
  map.setOpenings(closed, state.chests.map((c) => ({ x: c.x, y: c.y, r: CHEST_RADIUS })));
}

function distanceTo(b: Barrier, x: number, y: number): number {
  return dist(x, y, clamp(x, b.x0, b.x1 + 1), clamp(y, b.y0, b.y1 + 1));
}

/** What a player standing here would open, take or read. Whatever lies nearer than the chest comes first; a note gives way to everything. */
export function inReach(state: WorldState, d: Dungeon, x: number, y: number): { chest: Chest } | { gate: Barrier } | { drop: Drop } | { note: NoteSpot } | null {
  let chest: Chest | null = null;
  let best = REACH + CHEST_RADIUS;
  for (const c of state.chests) {
    const gap = dist(x, y, c.x, c.y);
    if (!c.open && gap < best) [chest, best] = [c, gap];
  }
  const drop = dropNear(state, x, y, chest ? Math.max(0, best - CHEST_RADIUS) : REACH);
  if (drop) return { drop };
  if (chest) return { chest };
  const gate = d.barriers.find((b) => b.kind === 'gate' && !state.opened.includes(b.id) && distanceTo(b, x, y) < REACH + 0.2);
  if (gate) return { gate };
  const note = d.notes.find((n) => dist(x, y, n.x, n.y) < REACH);
  return note ? { note } : null;
}

export function guarded(state: WorldState, chest: Chest): boolean {
  return state.enemies.some((e) => e.roomId === chest.roomId && e.action !== 'dead');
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

function take(p: PlayerState, id: BoonId): void {
  p.boons.push(id);
  if (id === 'heart') {
    p.maxHp += 30;
    p.hp += 30;
  } else if (id === 'lungs') p.maxStamina += 30;
  else if (id === 'flask') p.flasks += 2;
  else if (id === 'timing') p.parryEase *= 1.4;
}

/** The part of a player's input that is about opening things. */
export function useThings(p: PlayerState, input: PlayerInput, ctx: LootContext): void {
  const { state, events, map } = ctx;
  const pressed = input.use && !p.useHeld;
  p.useHeld = input.use;
  if (p.action === 'dead') return;

  if (p.offer && input.choose >= 0 && input.choose < p.offer.length) {
    take(p, p.offer[input.choose]);
    events.push({ type: 'boon', actorId: p.id, id: p.offer[input.choose] });
    p.offer = null;
  }
  if (!pressed || p.offer) return;

  const found = inReach(state, map.dungeon, p.x, p.y);
  if (!found) return;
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
  if (guarded(state, chest)) {
    events.push({ type: 'denied', actorId: p.id, why: 'foes' });
    return;
  }
  if (chest.kind === 'mimic') return wakeMimic(chest, ctx);
  chest.open = true;
  events.push({ type: 'chestOpened', chestId: chest.id, kind: chest.kind, x: chest.x, y: chest.y });
  if (chest.kind === 'fragment') {
    state.fragments++;
    events.push({ type: 'fragment', count: state.fragments });
    return;
  }
  p.offer = shuffled(BOON_IDS.filter((id) => !p.boons.includes(id) && (id !== 'timing' || CLASSES[p.classId].shieldArc > 0)), state).slice(0, 3);
  if (p.offer.length) events.push({ type: 'offer', actorId: p.id, options: p.offer });
  else p.offer = null;
}

/** What else a blade meets: a mimic pretending, or a cracked wall. */
export function strikeThings(p: PlayerState, reach: number, arc: number, ctx: LootContext): void {
  const facing = (x: number, y: number, slack: number) => Math.abs(angleDiff(Math.atan2(y - p.y, x - p.x), p.facing)) < arc / 2 + slack;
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

/** The same for things that fly: whatever is within `r` of where one came down. True if it met a chest that was not one. */
export function strikeSpot(x: number, y: number, r: number, heavy: boolean, ctx: LootContext): boolean {
  const mimic = ctx.state.chests.find((c) => c.kind === 'mimic' && dist(x, y, c.x, c.y) <= r + CHEST_RADIUS);
  if (mimic) wakeMimic(mimic, ctx);
  for (const b of ctx.map.dungeon.barriers) {
    if (b.kind !== 'cracked' || ctx.state.opened.includes(b.id) || distanceTo(b, x, y) > r + 0.5) continue;
    if (heavy) openBarrier(b, ctx);
    else ctx.events.push({ type: 'wallHit', x, y });
  }
  return mimic !== undefined;
}

export const rollCost = (p: PlayerState): number => kitOf(p).roll.stamina * (p.boons.includes('boots') ? 0.6 : 1);
export const flaskHeal = (p: PlayerState): number => kitOf(p).flask.heal * (p.boons.includes('brew') ? 1.5 : 1);
