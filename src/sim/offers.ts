/** What someone is given to choose between, and what they get for choosing it. */
import { BOONS, type BoonId } from './data/boons';
import { CLASSES } from './data/classes';
import { nextRandom } from './math';
import type { PlayerState, SimEvent, WorldState } from './types';

/** Coins for someone who already has everything there is to offer. */
export const CONSOLATION = 40;

/** Whether this could be offered to them at all. */
export function fits(id: BoonId, p: PlayerState): boolean {
  const b = BOONS[id];
  if (p.boons.includes(id) || !p.known.includes(id) || (b.only && b.only !== p.classId)) return false;
  // Raising the dead strikes nobody, so there is nothing for this to feed on.
  if (id === 'bloodprice' && p.classId === 'warlock') return false;
  if (id === 'timing') return CLASSES[p.classId].shieldArc > 0;
  return !b.pair || b.pair.every((f) => p.boons.some((o) => BOONS[o].family === f));
}

/** Likelier the better it goes with what they have, so that a run can become something. */
function weight(id: BoonId, p: PlayerState): number {
  const b = BOONS[id];
  if (b.pair) return 4;
  if (b.only) return 1.6;
  return b.family && p.boons.some((o) => BOONS[o].family === b.family) ? 2 : 1;
}

/** Up to three of a kind. spare: those just turned down, which come back only if there is nothing else. */
export function choices(p: PlayerState, kind: 'gift' | 'power', state: WorldState, spare: readonly BoonId[] = []): BoonId[] {
  const all = p.known.filter((id) => BOONS[id].kind === kind && fits(id, p));
  const fresh = all.filter((id) => !spare.includes(id));
  const from = fresh.length ? fresh : all;
  const out: BoonId[] = [];
  while (out.length < 3 && from.length) {
    let at = nextRandom(state) * from.reduce((sum, id) => sum + weight(id, p), 0);
    const i = Math.max(0, from.findIndex((id) => (at -= weight(id, p)) < 0));
    out.push(...from.splice(i, 1));
  }
  return out;
}

/** Puts a choice in front of someone. */
export function offer(p: PlayerState, kind: 'gift' | 'power', state: WorldState, events: SimEvent[]): void {
  const options = choices(p, kind, state);
  if (options.length) {
    p.offer = options;
    events.push({ type: 'offer', actorId: p.id, options });
  } else {
    p.coins += CONSOLATION;
    events.push({ type: 'coins', actorId: p.id, amount: CONSOLATION, x: p.x, y: p.y });
  }
}

/** A choice from something opened for the whole party, which this one may not be free to make yet. */
export function owe(p: PlayerState, kind: 'gift' | 'power', state: WorldState, events: SimEvent[]): void {
  (p.owed ??= []).push(kind);
  settle(p, state, events);
}

/** Puts the next waiting choice before someone who is up and has none in front of them. */
export function settle(p: PlayerState, state: WorldState, events: SimEvent[]): void {
  while (p.action !== 'dead' && !p.offer && p.owed?.length) offer(p, p.owed.shift()!, state, events);
}

export function take(p: PlayerState, id: BoonId): void {
  p.boons.push(id);
  if (id === 'heart') {
    p.maxHp += 20;
    p.hp += 20;
  } else if (id === 'lungs') p.maxStamina += 20;
  else if (id === 'flask') {
    p.flaskCap += 1;
    p.flasks += 1;
  }
  else if (id === 'timing') p.parryEase *= 1.2;
}

/** Hears the answer. */
export function decide(p: PlayerState, choose: number, state: WorldState, events: SimEvent[]): void {
  if (!p.offer || choose < 0) return;
  if (choose === 3) {
    if (p.rerolls < 1) return;
    p.rerolls--;
    p.offer = choices(p, BOONS[p.offer[0]].kind, state, p.offer);
    events.push({ type: 'offer', actorId: p.id, options: p.offer });
    return;
  }
  const id = p.offer[choose];
  if (!id) return;
  take(p, id);
  p.offer = null;
  events.push({ type: 'boon', actorId: p.id, id });
}
