/** Flasks lying about: they roll out of what is broken or opened, and whoever walks over one with room for it has it. */
import { dist } from './math';
import type { PlayerState, SimEvent, WorldState } from './types';

/** How near one must come, and how long it takes to land. */
const NEAR = 0.65;
const LANDS = 24;

/** What anyone can carry, however few they set out with. */
const POCKETS = 3;
export const flasksFor = (carried: number, perks: readonly string[]): number => Math.max(POCKETS, carried) + (perks.includes('belt') ? 1 : 0) + (perks.includes('satchel') ? 1 : 0);

export const roomForFlask = (p: PlayerState): boolean => p.flasks < p.flaskCap;

export function leavePhial(state: WorldState, x: number, y: number): void {
  state.phials.push({ id: state.nextId++, x, y, tick: state.tick });
}

/** Whoever is nearest, of those with room for it. */
export function gatherPhials(state: WorldState, events: SimEvent[]): void {
  if (!state.phials.length) return;
  state.phials = state.phials.filter((o) => {
    if (state.tick - o.tick < LANDS) return true;
    const gap = (p: PlayerState) => dist(p.x, p.y, o.x, o.y);
    const [who] = state.players.filter((p) => p.action !== 'dead' && roomForFlask(p) && gap(p) <= NEAR).sort((a, b) => gap(a) - gap(b));
    if (!who) return true;
    who.flasks++;
    events.push({ type: 'flask', actorId: who.id, x: o.x, y: o.y });
    return false;
  });
}
