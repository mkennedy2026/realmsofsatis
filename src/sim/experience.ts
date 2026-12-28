/** What the party learns in a run. It looks on at what each tick has brought, and nothing in the game hangs on it. */
import { ELITE_XP, FOE_XP, PUZZLE_XP, ROOM_XP, WIN_XP, XP_RATE } from './data/xp';
import type { Dungeon } from './dungeon/types';
import { inRoom } from './senses';
import type { SimEvent, WorldState } from './types';

/** Adds up what these events are worth, and says so over each foe and puzzle. Everyone in the run gets all of it, whoever struck the blow. */
export function learn(state: WorldState, dungeon: Dungeon, events: SimEvent[]): void {
  // Rounded one at a time, so that the numbers shown always add up to the total.
  const gain = (worth: number): number => {
    const amount = Math.round(worth * XP_RATE[state.difficulty]);
    state.xp += amount;
    return amount;
  };
  for (const ev of [...events]) {
    if (ev.type === 'death') {
      const foe = state.enemies.find((e) => e.id === ev.actorId);
      if (foe && !foe.called) events.push({ type: 'xp', amount: gain(FOE_XP[foe.type] * (foe.elite ? ELITE_XP : 1)), x: ev.x, y: ev.y });
    } else if (ev.type === 'roomEntered') {
      // Nobody learns anything from the room they set out in.
      const [start] = dungeon.playerSpawns;
      if (!start || !inRoom(dungeon.rooms[ev.roomId], start.x, start.y)) gain(ROOM_XP);
    } else if (ev.type === 'solved') events.push({ type: 'xp', amount: gain(PUZZLE_XP), x: ev.x, y: ev.y });
    else if (ev.type === 'victory') gain(WIN_XP);
  }
}
