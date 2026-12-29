/**
 * How a boss makes his entrance. It begins when someone walks into his room, is the same moment for the whole party
 * because it is kept in the state, and comes once in a run however often anyone leaves and returns.
 */
import { setAction } from './actor';
import { ENEMIES } from './data/enemies';
import type { Dungeon } from './dungeon/types';
import { dist } from './math';
import { inRoom } from './senses';
import type { Action, EnemyState, PlayerState, SimEvent, WorldState } from './types';

/** How far inside the room someone must be: where a boss would first look up. */
const WITHIN = 0.4;

/** What a boss may be about when he is met. */
const READY: ReadonlySet<Action> = new Set(['idle', 'move', 'sunk']);

const isBoss = (e: EnemyState): boolean => ENEMIES[e.type].boss === true;

function begin(bosses: EnemyState[], guests: PlayerState[], state: WorldState, events: SimEvent[]): void {
  const [first] = bosses;
  const seconds = Math.max(...bosses.map((e) => ENEMIES[e.type].intro ?? 0));
  for (const e of state.enemies) {
    if (e.roomId !== first.roomId || e.action === 'dead') continue;
    e.intro = seconds;
    e.moving = false;
    if (bosses.includes(e)) {
      const near = guests.reduce((a, p) => (dist(p.x, p.y, e.x, e.y) < dist(a.x, a.y, e.x, e.y) ? p : a));
      e.targetId = near.id;
      e.facing = Math.atan2(near.y - e.y, near.x - e.x);
      setAction(e, 'intro');
    } else if (e.action === 'attack') setAction(e, 'idle');
  }
  events.push({ type: 'bossIntro', roomId: first.roomId, actorId: first.id, seconds, x: first.x, y: first.y });
}

/** Runs once a tick, before any foe has moved or any blow has landed. */
export function runIntros(state: WorldState, dungeon: Dungeon, events: SimEvent[], dt: number): void {
  for (const e of state.enemies) {
    if (e.intro <= 0) continue;
    e.intro = Math.max(0, e.intro - dt);
    if (e.intro <= 0 && e.action === 'intro') setAction(e, 'idle');
  }
  for (const room of state.rooms) {
    if (room.introduced) continue;
    const bosses = state.enemies.filter((e) => e.roomId === room.id && isBoss(e) && e.action !== 'dead');
    if (!bosses.length) continue;
    // Whoever has walked in, or has shot at one of them from the door.
    const up = state.players.filter((p) => p.action !== 'dead');
    const guests = up.filter((p) => inRoom(dungeon.rooms[room.id], p.x, p.y, WITHIN) || bosses.some((e) => e.targetId === p.id));
    if (!guests.length) continue;
    room.introduced = true;
    // A fight that is already under way is not stopped for it.
    if (bosses.every((e) => READY.has(e.action))) begin(bosses, guests, state, events);
  }
  // Nothing gets through to anyone who is there to see it: not from the room, nor from whatever followed them in.
  const held = new Set(state.enemies.filter((e) => e.intro > 0).map((e) => e.roomId));
  for (const id of held) for (const p of state.players) if (inRoom(dungeon.rooms[id], p.x, p.y)) p.cover = 0;
}
