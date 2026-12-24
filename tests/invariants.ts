/** Things that must be true of the world after every single tick, whatever anyone does. */
import { isFloor, type Dungeon } from '../src/sim/dungeon/types';
import type { SimEvent } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';

export function overlapsWall(d: Dungeon, x: number, y: number, r: number): boolean {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isFloor(d, tx, ty)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if (Math.hypot(x - cx, y - cy) < r - 1e-3) return true;
    }
  }
  return false;
}

/** Returns a description of the first broken rule, or null. */
export function broken(sim: Simulation, events: readonly SimEvent[]): string | null {
  const s = sim.state;
  const at = `tick ${s.tick}`;
  for (const a of [...s.players, ...s.enemies]) {
    const who = `${a.kind === 'player' ? a.playerId : a.type}#${a.id} ${at}`;
    for (const [key, value] of Object.entries(a)) {
      if (typeof value === 'number' && !Number.isFinite(value)) return `${who}: ${key} is ${value}`;
      if (value === undefined) return `${who}: ${key} is undefined`;
    }
    if (a.hp < 0 || a.hp > a.maxHp) return `${who}: hp ${a.hp}`;
    if ((a.hp === 0) !== (a.action === 'dead')) return `${who}: hp ${a.hp} but ${a.action}`;
    if (Math.abs(a.facing) > 20) return `${who}: facing has wound up to ${a.facing}`;
    if (Math.hypot(a.kx, a.ky) > 60) return `${who}: flung at ${Math.hypot(a.kx, a.ky).toFixed(0)} m/s`;
    if (overlapsWall(sim.dungeon, a.x, a.y, a.radius)) return `${who}: in a wall at ${a.x.toFixed(3)},${a.y.toFixed(3)} (${a.action})`;
    if (a.kind === 'player' && (a.stamina < 0 || a.stamina > a.maxStamina)) return `${who}: stamina ${a.stamina}`;
  }
  for (const b of s.bolts) {
    if (![b.x, b.y, b.vx, b.vy, b.life].every(Number.isFinite)) return `${at}: bolt gone wrong ${JSON.stringify(b)}`;
    if (!isFloor(sim.dungeon, Math.floor(b.x), Math.floor(b.y))) return `${at}: bolt inside a wall at ${b.x},${b.y}`;
  }
  if (s.bolts.length > 40) return `${at}: ${s.bolts.length} bolts in the air`;
  for (const e of events) {
    if (e.type === 'hit' && !(e.damage > 0)) return `${at}: hit for ${e.damage}`;
  }
  const alive = s.enemies.some((e) => e.action !== 'dead');
  if (s.phase === 'victory' && alive) return `${at}: victory with foes standing`;
  if (s.phase === 'playing' && !alive && s.enemies.length) return `${at}: all foes dead but still playing`;
  return null;
}
