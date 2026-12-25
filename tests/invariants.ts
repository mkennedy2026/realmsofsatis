/** Things that must be true of the world after every single tick, whatever anyone does. */
import { isFloor, type Dungeon } from '../src/sim/dungeon/types';
import { BASES, usable } from '../src/sim/data/arms';
import { BAG } from '../src/sim/gear';
import { cleanItem, kitOf } from '../src/sim/items';
import { ENEMIES } from '../src/sim/data/enemies';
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
  for (const p of s.players) {
    if (p.action === 'block' && kitOf(p).skill) return `${at}: a ${p.classId} is behind a shield`;
    if (p.action === 'skill' && !kitOf(p).skill) return `${at}: a ${p.classId} has no skill to use`;
    if (p.skillRest < 0 || p.skillRest > (kitOf(p).skill?.rest ?? 0)) return `${at}: ${p.playerId} rests for ${p.skillRest}`;
  }
  const items = [...s.drops.map((d) => d.item), ...s.players.flatMap((p) => [p.gear.weapon, p.gear.offhand, ...p.bag])];
  if (new Set(items.map((i) => i.id)).size !== items.length) return `${at}: the same thing is in two places`;
  if (items.some((i) => i.id < 1 || i.id >= s.nextItem)) return `${at}: an item was never given a number`;
  if (s.tick % 60 === 0) for (const i of items) if (!cleanItem(i)) return `${at}: no forge made ${JSON.stringify(i)}`;
  for (const d of s.drops) if (!isFloor(sim.dungeon, Math.floor(d.x), Math.floor(d.y))) return `${at}: ${d.item.name} lies in a wall`;
  for (const p of s.players) {
    if (p.bag.length > BAG) return `${at}: ${p.playerId} carries ${p.bag.length} things`;
    for (const slot of ['weapon', 'offhand'] as const) {
      const { base } = p.gear[slot];
      if (BASES[base].slot !== slot || !usable(base, p.classId)) return `${at}: a ${p.classId} has a ${base} in the ${slot} hand`;
    }
    if (p.maxHp !== kitOf(p).maxHp + (p.boons.includes('heart') ? 30 : 0)) return `${at}: ${p.playerId} should not have ${p.maxHp} health`;
    if (p.maxStamina !== kitOf(p).maxStamina + (p.boons.includes('lungs') ? 30 : 0)) return `${at}: ${p.playerId} should not have ${p.maxStamina} stamina`;
  }
  if (new Set(s.read).size !== s.read.length) return `${at}: a note was found twice`;
  if (s.bolts.length > 40) return `${at}: ${s.bolts.length} bolts in the air`;
  for (const e of events) {
    if (e.type === 'hit' && !(e.damage > 0)) return `${at}: hit for ${e.damage}`;
  }
  for (const b of s.shells) {
    if (![b.x, b.y, b.left].every(Number.isFinite) || b.left <= 0) return `${at}: shell gone wrong ${JSON.stringify(b)}`;
  }
  if (s.shells.length > 60) return `${at}: ${s.shells.length} shells in the air`;
  const found = s.chests.filter((c) => c.kind === 'fragment' && c.open).length;
  if (s.fragments !== found) return `${at}: ${s.fragments} fragments from ${found} chests`;
  if (s.chests.some((c) => c.kind === 'mimic' && c.open)) return `${at}: a mimic opened like a chest`;
  if (new Set(s.opened).size !== s.opened.length) return `${at}: a barrier opened twice`;
  if (s.traps.length !== sim.dungeon.traps.length) return `${at}: ${s.traps.length} traps remembered`;
  for (const p of s.players) {
    if (new Set(p.boons).size !== p.boons.length) return `${at}: ${p.playerId} has the same boon twice`;
    if (p.offer && (p.offer.length < 1 || p.offer.length > 3)) return `${at}: ${p.playerId} was offered ${p.offer.length} boons`;
  }

  const bosses = s.enemies.filter((e) => ENEMIES[e.type].boss);
  const bossUp = bosses.some((e) => e.action !== 'dead');
  if (sim.dungeon.exit) {
    if (s.exitOpen && bossUp) return `${at}: the way down is open and the boss is up`;
    if (s.phase === 'victory' && !s.exitOpen) return `${at}: victory without the way down`;
    return null;
  }
  const alive = s.enemies.some((e) => e.action !== 'dead');
  if (s.phase === 'victory' && alive) return `${at}: victory with foes standing`;
  if (s.phase === 'playing' && !alive && s.enemies.length) return `${at}: all foes dead but still playing`;
  return null;
}
