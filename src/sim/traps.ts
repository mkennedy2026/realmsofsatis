/** Spikes, swinging blades and the workings of the mine, all on the world's own clock. */
import { hurt, untouchable } from './combat';
import { boxContact, type Box, type CollisionMap } from './collision';
import type { DepthsMachine, DepthsMachineKind } from './dungeon/depths-machinery';
import type { Dungeon, Trap } from './dungeon/types';
import { clamp, dist } from './math';
import type { Entity, SimEvent, WorldState } from './types';

/** Seconds the spikes rattle before they rise, and then stay up. */
const WARN = 0.55;
const UP = 0.72;
const SPIKE_DAMAGE = 20;
const BLADE_DAMAGE = 26;
/** Half the width of the blade. */
const BLADE_HALF = 0.5;

const clock = (state: WorldState, trap: Trap): number => state.tick / 60 + trap.phase;

export function spikesAt(trap: Trap, seconds: number): { state: 'down' | 'warn' | 'up'; progress: number } {
  const t = (((seconds + trap.phase) % trap.period) + trap.period) % trap.period;
  const down = trap.period - WARN - UP;
  if (t < down) return { state: 'down', progress: t / down };
  if (t < down + WARN) return { state: 'warn', progress: (t - down) / WARN };
  return { state: 'up', progress: (t - down - WARN) / UP };
}

/** A walking foe waits just before a spike plate when it can cross during the next safe phase. */
export function waitAtSpikes(map: CollisionMap, a: Entity, vx: number, vy: number, time: number, dt: number): boolean {
  if (map.dungeon.realm === 'depths') return false;
  const slab = (at: number, speed: number, low: number, high: number): [number, number] => {
    if (Math.abs(speed) < 1e-6) return at < low || at > high ? [Infinity, -Infinity] : [-Infinity, Infinity];
    const lo = (low - at) / speed, hi = (high - at) / speed;
    return speed > 0 ? [lo, hi] : [hi, lo];
  };
  for (const t of map.dungeon.traps) {
    if (t.kind !== 'spikes') continue;
    const [xl, xh] = slab(a.x, vx, t.x0 - 0.08, t.x1 + 1.08);
    const [yl, yh] = slab(a.y, vy, t.y0 - 0.08, t.y1 + 1.08);
    const arrive = Math.max(xl, yl), depart = Math.min(xh, yh);
    // Never stop on a plate, or at a plate the foe isn't about to step onto.
    if (arrive < 0 || arrive > dt || depart <= arrive) continue;
    const safe = t.period - UP;
    // Do not wait forever if there isn't enough time to cross even during a full safe phase.
    if (depart - arrive >= safe) continue;
    const phase = ((time + t.phase) % t.period + t.period) % t.period;
    if (phase + depart >= safe) return true;
  }
  return false;
}

/** Where the blade is now. swing: -1 at the west end, 1 at the east. */
export function bladeAt(trap: Trap, seconds: number): { x: number; y: number; swing: number } {
  const swing = Math.sin(((seconds + trap.phase) / trap.period) * Math.PI * 2);
  const half = (trap.x1 - trap.x0) / 2;
  return { x: trap.x0 + half + swing * half, y: trap.y0, swing };
}

const DAMAGE: Record<DepthsMachineKind, number> = { steamvent: 6, crusher: 12, lavaflow: 8, orecart: 9 };

export function machineryOf(d: Dungeon & { machinery?: DepthsMachine[] }): readonly DepthsMachine[] {
  return d.machinery ?? [];
}

/** The seeded timings are exact multiples of a tenth. Compare whole ticks, even after many cycles. */
export function machineAt(m: DepthsMachine, tick: number) {
  const period = Math.round(m.period * 60), warn = Math.round(m.warn * 60), active = Math.round(m.active * 60);
  const time = tick + Math.round(m.phase * 60);
  const cycle = Math.floor(time / period), t = time - cycle * period;
  if (t < warn) return { cycle, state: 'warn', progress: t / warn } as const;
  if (t < warn + active) return { cycle, state: 'active', progress: (t - warn) / active } as const;
  return { cycle, state: 'safe', progress: (t - warn - active) / (period - warn - active) } as const;
}

/** Park at the far buffer until the next trip; there is no invisible return run. */
export function cartAt(m: DepthsMachine, beat: ReturnType<typeof machineAt>): Box & { dir: number } {
  const forward = beat.cycle % 2 === 0;
  const travel = beat.state === 'warn' ? 0 : beat.state === 'safe' ? 1 : beat.progress;
  const t = forward ? travel : 1 - travel;
  return {
    x: m.x0 + 0.5 + (m.x1 - m.x0) * t,
    y: m.y0 + 0.5 + (m.y1 - m.y0) * t,
    halfX: 0.5, halfY: 0.5, escape: m.axis === 'x' ? 'y' : 'x',
    dir: (m.axis === 'x' ? 0 : Math.PI / 2) + (forward ? 0 : Math.PI),
  };
}

/** The tooth tips reach 0.41 m past the face pivot. Leave room to run until the actual strike. */
export function crusherAt(m: DepthsMachine, { state, progress }: ReturnType<typeof machineAt>) {
  const halfX = (m.x1 - m.x0 + 1) / 2, halfY = (m.y1 - m.y0 + 1) / 2;
  const span = m.axis === 'x' ? halfY : halfX;
  const closed = state === 'warn' ? 0.16 * progress + 0.84 * progress ** 9
    : state === 'active' ? 1 : Math.max(0, 1 - progress * 7) ** 2;
  const offset = Math.max(state === 'warn' ? 0.78 : 0.36, 0.36 + (span - 0.54) * (1 - closed));
  return { x: m.x0 + halfX, y: m.y0 + halfY, halfX, halfY, escape: m.axis,
    gap: Math.max(0, offset - 0.41), offset, closed };
}

/** Rebuild only when the world clock changes, including snapshot restores and online prediction. */
export function machineSolids(dungeon: Dungeon, clock: () => number) {
  const machines = machineryOf(dungeon).filter(m => m.kind === 'orecart' || m.kind === 'crusher');
  if (!machines.length) return;
  // Steer towards the sidings or the gap between jaws, even while the crusher is shut.
  const avoid: number[] = [];
  for (const m of machines) {
    for (let y = m.y0; y <= m.y1; y++) for (let x = m.x0; x <= m.x1; x++) {
      const edge = m.axis === 'x' ? y === m.y0 || y === m.y1 : x === m.x0 || x === m.x1;
      if (m.kind === 'orecart' || edge) avoid.push(y * dungeon.width + x);
    }
  }
  const boxes: Box[] = [];
  let last = -1;
  const current = () => {
    const tick = clock();
    if (tick !== last) {
      boxes.length = 0;
      for (const m of machines) {
        const beat = machineAt(m, tick);
        boxes.push(m.kind === 'orecart' ? cartAt(m, beat) : crusherAt(m, beat));
      }
      last = tick;
    }
    return boxes;
  };
  return { boxes: current, avoid };
}

export function runTraps(state: WorldState, map: CollisionMap, living: Entity[], events: SimEvent[]): void {
  const { dungeon } = map;
  const { traps } = dungeon;
  for (const trap of traps) {
    const now = state.tick / 60;
    const memory = state.traps[trap.id];
    // A blade makes two passes in a period, turning round at each end.
    const cycle = Math.floor(trap.kind === 'blade' ? (clock(state, trap) / trap.period + 0.25) * 2 : clock(state, trap) / trap.period);
    if (cycle !== memory.cycle) {
      memory.cycle = cycle;
      memory.struck = [];
    }

    if (trap.kind === 'spikes') {
      const { state: spikes, progress } = spikesAt(trap, now);
      if (spikes !== 'up' || progress > 0.85) continue;
      if (progress * UP < 1 / 60 + 1e-6) events.push({ type: 'trap', id: trap.id, kind: 'spikes', x: (trap.x0 + trap.x1 + 1) / 2, y: (trap.y0 + trap.y1 + 1) / 2 });
      for (const a of living) {
        if (a.action === 'dead' || memory.struck.includes(a.id) || untouchable(a)) continue;
        if (dist(a.x, a.y, clamp(a.x, trap.x0, trap.x1 + 1), clamp(a.y, trap.y0, trap.y1 + 1)) >= 0.08) continue;
        memory.struck.push(a.id);
        hurt(a, SPIKE_DAMAGE, Math.PI / 2, 0, events);
      }
      continue;
    }

    const blade = bladeAt(trap, now);
    const before = bladeAt(trap, now - 1 / 60);
    if (Math.sign(blade.swing) !== Math.sign(before.swing)) events.push({ type: 'trap', id: trap.id, kind: 'blade', x: blade.x, y: blade.y });
    const dir = blade.x >= before.x ? 0 : Math.PI;
    for (const a of living) {
      if (a.action === 'dead' || memory.struck.includes(a.id) || untouchable(a)) continue;
      if (Math.abs(a.y - blade.y) > a.radius + 0.12 || Math.abs(a.x - blade.x) > a.radius + BLADE_HALF) continue;
      memory.struck.push(a.id);
      hurt(a, BLADE_DAMAGE, dir, 6, events);
    }
  }

  for (const m of machineryOf(dungeon)) {
    const beat = machineAt(m, state.tick);
    // Machine ids start at zero too. Keep their hit lists after the ordinary traps for snapshots.
    const slot = traps.length + m.id;
    if (state.traps[slot]?.cycle !== beat.cycle) state.traps[slot] = { cycle: beat.cycle, struck: [] };
    const cart = m.kind === 'orecart' ? cartAt(m, beat) : null;
    const solid = cart ?? (m.kind === 'crusher' ? crusherAt(m, beat) : null);
    if (!solid && beat.state !== 'active') continue;
    const { struck } = state.traps[slot];
    for (const a of living) {
      if (a.action === 'dead') continue;
      if (solid) {
        const hit = boxContact(a, solid);
        if (!hit) continue;
        // A standing or already struck actor still has to give way as the machine advances.
        if (hit.depth > 1e-7) map.pushOut(a);
      } else if (a.x < m.x0 || a.x >= m.x1 + 1 || a.y < m.y0 || a.y >= m.y1 + 1) continue;
      if (beat.state !== 'active' || struck.includes(a.id)) continue;
      // A roll through contact or a protected entrance spends this stroke, not just one frame.
      struck.push(a.id);
      if (untouchable(a) || (a.kind === 'enemy' && a.intro > 0)) continue;
      hurt(a, DAMAGE[m.kind], cart?.dir ?? Math.PI / 2, cart ? 3 : 0, events);
    }
  }
}
