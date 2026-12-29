/** Things that must be true of the world after every single tick, whatever anyone does. */
import { isFloor, type Dungeon } from '../src/sim/dungeon/types';
import { BASES, usable } from '../src/sim/data/arms';
import { BOONS } from '../src/sim/data/boons';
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

/** The same for powers, coins, curses, puzzles and all the things that stand about. */
function uncannyThings(sim: Simulation, events: readonly SimEvent[]): string | null {
  const s = sim.state;
  const d = sim.dungeon;
  for (const e of s.enemies) {
    if (e.bleed < 0 || e.bleed > 5 || e.burn < 0 || e.bleedFor < 0 || e.chill < 0) return `${e.type}#${e.id} burns ${e.burn}, bleeds ${e.bleed} for ${e.bleedFor}, is cold for ${e.chill}`;
    if (e.action === 'dead' && e.actionTime > 0.1 && (e.burn || e.bleed)) return `a dead ${e.type} is still bleeding`;
  }
  for (const p of s.players) {
    if (!Number.isInteger(p.coins) || p.coins < 0) return `${p.playerId} has ${p.coins} coins`;
    if (p.curse && p.curse.rooms < 1) return `${p.playerId} has a curse that should have lifted`;
    if (p.rerolls < 0) return `${p.playerId} has ${p.rerolls} throws left`;
    if (p.toll < 0 || p.roused < 0 || p.nocked < 0 || p.fury < 0) return `${p.playerId} is owed something`;
    for (const id of p.boons) if (!p.known.includes(id) || (BOONS[id].only && BOONS[id].only !== p.classId)) return `a ${p.classId} has ${id}`;
    if (p.offer?.some((id) => p.boons.includes(id) || !p.known.includes(id))) return `${p.playerId} was offered ${p.offer}`;
  }
  for (const patch of s.patches) if (!(patch.left > 0 && patch.r > 0) || !isFloor(d, Math.floor(patch.x), Math.floor(patch.y))) return `bad ground ${JSON.stringify(patch)}`;
  if (s.patches.length > 24) return `${s.patches.length} patches of ground`;
  const ids = [...s.things, ...s.enemies, ...s.players].map((t) => t.id);
  if (new Set(ids).size !== ids.length) return 'two things have the same number';
  for (const t of s.things) if (!isFloor(d, Math.floor(t.x), Math.floor(t.y))) return `a ${t.kind} in the wall at ${t.x},${t.y}`;
  for (const spot of d.puzzles) {
    const now = s.puzzles[spot.id];
    if (now.step < 0 || now.left < 0 || now.rest < 0 || (spot.kind === 'bells' && now.step > spot.order.length)) return `puzzle gone wrong ${JSON.stringify(now)}`;
    if (!now.solved && s.chests.some((c) => c.roomId === spot.roomId && c.open)) return `the chest of an unsolved puzzle is open`;
  }
  for (const [a, b] of d.forks) {
    const took = [a, b].filter((id) => s.chests.some((c) => c.roomId === id && c.open));
    if (took.length > 1) return 'both vaults have been opened';
    if (took.length && !s.rooms[took[0] === a ? b : a].shut) return 'the other vault is still to be had';
  }
  for (const e of events) if (e.type === 'coins' && e.amount <= 0) return `a purse of ${e.amount}`;
  if (!Number.isInteger(s.xp) || s.xp < 0) return `the party has learned ${s.xp}`;
  if (events.length > 400) return `${events.length} things happened at once`;
  return null;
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
    if (p.maxHp !== kitOf(p).maxHp + (p.boons.includes('heart') ? 20 : 0) - p.toll) return `${at}: ${p.playerId} should not have ${p.maxHp} health`;
    if (p.maxStamina !== kitOf(p).maxStamina + (p.boons.includes('lungs') ? 20 : 0)) return `${at}: ${p.playerId} should not have ${p.maxStamina} stamina`;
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
  const machines = (sim.dungeon as { machinery?: unknown[] }).machinery?.length ?? 0;
  if (s.traps.length !== sim.dungeon.traps.length + machines) return `${at}: ${s.traps.length} traps remembered`;
  for (const p of s.players) {
    if (new Set(p.boons).size !== p.boons.length) return `${at}: ${p.playerId} has the same boon twice`;
    if (p.offer && (p.offer.length < 1 || p.offer.length > 3)) return `${at}: ${p.playerId} was offered ${p.offer.length} boons`;
  }

  const uncanny = uncannyThings(sim, events);
  if (uncanny) return `${at}: ${uncanny}`;

  const hall = sim.dungeon.exit && sim.dungeon.rooms.find((r) => sim.dungeon.exit!.x >= r.x0 && sim.dungeon.exit!.x <= r.x1 + 1 && sim.dungeon.exit!.y >= r.y0 && sim.dungeon.exit!.y <= r.y1 + 1);
  const bosses = s.enemies.filter((e) => ENEMIES[e.type].boss && (!hall || e.roomId === hall.id));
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
