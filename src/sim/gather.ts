/**
 * The gathering stone of a fighting room, in a party. Nobody is shut in by walking through the door:
 * the room's bars stay up, and whatever is awake in there chases as it would anywhere, until every
 * living hero stands at the stone in the middle and holds it together. Then all the bars come down
 * at once, and the fight begins. Alone, the bars fall behind you as they always have.
 *
 * This is not the revival stone, which is carried and spent; this one stays where it is.
 * Boss dens and halls keep their own way in (see Simulation.mindBars): their entrances and reveals
 * are staged around the first hero through the door, and the party is admitted behind them.
 */
import type { CollisionMap } from './collision';
import type { Dungeon } from './dungeon/types';
import { distanceTo, updateOpenings } from './loot';
import { dist } from './math';
import { inRoom } from './senses';
import { thing } from './things';
import { machineryOf } from './traps';
import type { PlayerInput, PlayerState, SimEvent, Thing, WorldState } from './types';

/** How near the stone each hero must stand to hold it. */
export const GATHER_REACH = 1.6;
/** Seconds every one of them must hold it together. */
export const GATHER_TIME = 0.75;
/** Floor kept clear about the stone: a hero on each side has room to stand. */
const CLEAR = 0.9;

/** A fighting room whose bars a party brings down together: not a boss's, nor one of two vaults. */
export function ordinaryGate(d: Dungeon, roomId: number): boolean {
  const role = d.rooms[roomId]?.role;
  if (role === 'lair' || role === 'hall' || d.forks.some((f) => f.includes(roomId))) return false;
  return d.barriers.some((b) => b.kind === 'bars' && b.roomId === roomId);
}

export const gatherStone = (state: WorldState, roomId: number): Thing | undefined =>
  state.things.find((t) => t.kind === 'gatherstone' && t.roomId === roomId);

/** Whether a room's stone can still be held: its fight is there to be begun. */
export const gathering = (state: WorldState, t: Thing): boolean => {
  const room = state.rooms[t.roomId];
  return !room.locked && !room.sprung && !room.cleared;
};

/** Keep the escape route open until any enemies that chased out are back or defeated. */
export function foesOutside(state: WorldState, d: Dungeon, roomId: number): boolean {
  const room = d.rooms[roomId];
  return state.enemies.some(e => e.roomId === roomId && e.action !== 'dead' && !inRoom(room, e.x, e.y, e.radius));
}

/** The open floor nearest the middle of a room, well away from doors, props, chests, traps and machines. */
export function gatherSpot(d: Dungeon, map: CollisionMap, state: WorldState, roomId: number): { x: number; y: number } | null {
  const r = d.rooms[roomId];
  const [cx, cy] = [(r.x0 + r.x1 + 1) / 2, (r.y0 + r.y1 + 1) / 2];
  const rects = [...d.traps, ...machineryOf(d)];
  const spots: { x: number; y: number; d: number }[] = [];
  for (let y = r.y0 + 1.5; y <= r.y1 - 0.5; y += 0.5) for (let x = r.x0 + 1.5; x <= r.x1 - 0.5; x += 0.5) spots.push({ x, y, d: dist(x, y, cx, cy) });
  spots.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  for (const { x, y } of spots) {
    if (!inRoom(r, x, y, 1.2) || !map.isOpen(Math.floor(x), Math.floor(y)) || !map.isFree(x, y, CLEAR) || map.inWater(x, y)) continue;
    if (d.barriers.some((b) => distanceTo(b, x, y) < 2.6)) continue;
    if (rects.some((t) => x > t.x0 - 1 && x < t.x1 + 2 && y > t.y0 - 1 && y < t.y1 + 2)) continue;
    if (state.chests.some((c) => dist(c.x, c.y, x, y) < 1.5) || state.things.some((t) => dist(t.x, t.y, x, y) < 1.5)) continue;
    if (d.puzzles.some((p) => dist(p.x, p.y, x, y) < 1.5) || d.notes.some((n) => dist(n.x, n.y, x, y) < 1.2)) continue;
    if (d.enemySpawns.some((e) => e.roomId === roomId && dist(e.x, e.y, x, y) < 1.2)) continue;
    return { x, y };
  }
  return null;
}

/** Sets a stone in every fighting room whose fight has not begun; a party has come. */
export function placeGatherStones(d: Dungeon, map: CollisionMap, state: WorldState): void {
  for (const r of state.rooms) {
    if (!ordinaryGate(d, r.id) || r.locked || r.sprung || r.cleared || gatherStone(state, r.id)) continue;
    const at = gatherSpot(d, map, state, r.id);
    if (at) state.things.push(thing(state, 'gatherstone', at.x, at.y, r.id));
  }
}

/** Takes up the stones of fights not yet begun; one alone is shut in as ever. */
export function liftGatherStones(state: WorldState): void {
  state.things = state.things.filter((t) => t.kind !== 'gatherstone' || state.rooms[t.roomId].locked);
  for (const r of state.rooms) r.gather = 0;
}

/** The stone this player is near enough to hold, if its fight is still to begin. */
export function gatherNear(state: WorldState, p: PlayerState): Thing | undefined {
  if (p.action === 'dead') return undefined;
  return state.things.find((t) => t.kind === 'gatherstone' && gathering(state, t) && dist(p.x, p.y, t.x, t.y) <= GATHER_REACH);
}

/** The stone this player is holding this tick, if any; the use key is then spoken for. */
export function holdGather(state: WorldState, p: PlayerState, input: PlayerInput): Thing | undefined {
  return input.use ? gatherNear(state, p) : undefined;
}

/**
 * Once a tick, after everyone's input. held: who held which stone this tick, by the stone's id. When
 * all the living are holding the same stone together for long enough, every bar of its room comes down.
 */
export function runGather(map: CollisionMap, state: WorldState, events: SimEvent[], dt: number, held: ReadonlyMap<number, readonly number[]>): void {
  const living = state.players.filter((p) => p.action !== 'dead');
  for (const t of [...state.things]) {
    if (t.kind !== 'gatherstone') continue;
    const room = state.rooms[t.roomId];
    // Who is holding it as of this tick, for everyone's screen.
    t.used = [...(held.get(t.id) ?? [])];
    if (room.sprung || room.cleared) {
      state.things = state.things.filter((o) => o !== t);
      room.gather = 0;
      continue;
    }
    if (room.locked) {
      room.gather = 0;
      continue;
    }
    const all = living.length > 0 && living.every((p) => t.used.includes(p.id) && dist(p.x, p.y, t.x, t.y) <= GATHER_REACH);
    room.gather = all && !foesOutside(state, map.dungeon, t.roomId) ? (room.gather ?? 0) + dt : 0;
    if (room.gather < GATHER_TIME - 1e-9) continue;
    room.gather = 0;
    room.locked = true;
    room.admitting = false;
    room.entranceDoor = null;
    updateOpenings(state, map);
    for (const a of [...state.players, ...state.enemies]) if (a.action !== 'dead') map.pushOut(a);
    events.push({ type: 'locked', roomId: room.id });
  }
}
