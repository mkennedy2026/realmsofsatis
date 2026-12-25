/** Spikes and swinging blades. They keep time with the world's own clock and hurt friend and foe alike. */
import { hurt, untouchable } from './combat';
import type { Trap } from './dungeon/types';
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

/** Where the blade is now. swing: -1 at the west end, 1 at the east. */
export function bladeAt(trap: Trap, seconds: number): { x: number; y: number; swing: number } {
  const swing = Math.sin(((seconds + trap.phase) / trap.period) * Math.PI * 2);
  const half = (trap.x1 - trap.x0) / 2;
  return { x: trap.x0 + half + swing * half, y: trap.y0, swing };
}

export function runTraps(state: WorldState, traps: Trap[], living: Entity[], events: SimEvent[]): void {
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
}
