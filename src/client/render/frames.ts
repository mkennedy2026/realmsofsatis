/**
 * Which picture of an actor to show. Attacks are chosen by the phase of the
 * swing and walking by distance covered, so what you see is what the rules say.
 * The frame counts match tools/art/animations.py.
 */
import { attackOf, attackPhase } from '../../sim/combat';
import { TAU } from '../../sim/math';
import type { Entity } from '../../sim/types';

export type SheetId = 'knight' | 'skeleton' | 'bandit' | 'armored';

interface Sheet {
  /** Frames in wind-up, blow and recovery. */
  swing: [number, number, number];
  /** Metres covered by one walk cycle, moving normally and behind a shield. */
  stride: number;
  guardStride: number;
  death: number;
}

export const SHEETS: Record<SheetId, Sheet> = {
  knight: { swing: [2, 3, 2], stride: 1.48, guardStride: 0.8, death: 7 },
  skeleton: { swing: [2, 3, 2], stride: 1.08, guardStride: 1, death: 6 },
  bandit: { swing: [2, 3, 2], stride: 1.48, guardStride: 1, death: 7 },
  armored: { swing: [3, 3, 3], stride: 1.08, guardStride: 1, death: 7 },
};

export const DEATH_SECONDS = 0.75;

export function sheetOf(e: Entity): SheetId {
  return e.kind === 'player' ? e.classId : e.type;
}

function direction(angle: number, n: number): number {
  return ((Math.round((angle / TAU) * n) % n) + n) % n;
}

export function frameName(e: Entity, seconds: number): string {
  const sheet = SHEETS[sheetOf(e)];
  const d = direction(e.facing, 16);

  if (e.action === 'dead') {
    const i = Math.min(sheet.death - 1, Math.floor((e.actionTime / DEATH_SECONDS) * sheet.death));
    return `death_${direction(e.facing, 8)}_${i}`;
  }
  if (e.action === 'stagger') return `hurt_${d}_0`;

  if (e.action === 'attack') {
    const { phase, progress } = attackPhase(attackOf(e), e.actionTime);
    const [windup, blow, recover] = sheet.swing;
    const pick = (n: number) => Math.min(n - 1, Math.floor(progress * n));
    const i = phase === 'windup' ? pick(windup) : phase === 'active' ? windup + pick(blow) : windup + blow + pick(recover);
    // The knight alternates a forehand and a backhand cut.
    const clip = e.kind === 'player' && e.combo % 2 === 0 ? 'attack2' : 'attack1';
    return `${clip}_${d}_${i}`;
  }

  if (e.action === 'block') {
    if (e.moving) return `blockwalk_${d}_${Math.floor((e.walked / sheet.guardStride) * 8) % 8}`;
    return `block_${d}_${Math.floor(seconds * 1.6) % 2}`;
  }

  if (e.moving) return `walk_${d}_${Math.floor((e.walked / sheet.stride) * 8) % 8}`;
  return `idle_${d}_${Math.floor(seconds * 2.6 + e.id * 1.7) % 4}`;
}
