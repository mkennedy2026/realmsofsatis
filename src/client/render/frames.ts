/**
 * Which picture of an actor to show. Attacks are chosen by the phase of the
 * swing and walking by distance covered, so what you see is what the rules say.
 * The frame counts match tools/art/animations.py.
 */
import { attackOf, attackPhase } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { kitOf } from '../../sim/items';
import { TAU } from '../../sim/math';
import type { BaseId } from '../../sim/data/arms';
import type { ClassId, EnemyTypeId, Entity, Gear } from '../../sim/types';

export type SheetId = ClassId | EnemyTypeId;

interface Sheet {
  /** Frames in wind-up, blow and recovery. */
  swing: [number, number, number];
  /** Metres covered by one walk cycle, moving normally and behind a shield. */
  stride: number;
  guardStride: number;
  death: number;
  /** Only one ordinary attack, where most alternate two. */
  single?: boolean;
  /** Frames in a walk cycle, where it is not eight. */
  steps?: number;
}

export const SHEETS: Record<SheetId, Sheet> = {
  knight: { swing: [2, 3, 2], stride: 1.48, guardStride: 0.8, death: 7 },
  paladin: { swing: [2, 3, 2], stride: 1.48, guardStride: 0.8, death: 7 },
  mage: { swing: [2, 2, 3], stride: 1.32, guardStride: 1, death: 7, single: true },
  archer: { swing: [2, 2, 3], stride: 1.52, guardStride: 1, death: 7, single: true },
  skeleton: { swing: [2, 3, 2], stride: 1.08, guardStride: 1, death: 6 },
  bandit: { swing: [2, 3, 2], stride: 1.48, guardStride: 1, death: 7 },
  crossbow: { swing: [2, 2, 3], stride: 1.37, guardStride: 1, death: 7 },
  mimic: { swing: [2, 2, 3], stride: 1.1, guardStride: 1, death: 5, steps: 6 },
  sailor: { swing: [2, 3, 2], stride: 0.96, guardStride: 1, death: 7 },
  dutchman: { swing: [2, 3, 2], stride: 1.8, guardStride: 1, death: 7, steps: 4 },
  warlord: { swing: [3, 3, 3], stride: 1.58, guardStride: 1, death: 7 },
  armored: { swing: [3, 3, 3], stride: 1.08, guardStride: 1, death: 7 },
  twin: { swing: [3, 3, 3], stride: 1.27, guardStride: 1, death: 7 },
  bonecaller: { swing: [2, 3, 2], stride: 1.34, guardStride: 1, death: 6 },
  thief: { swing: [2, 3, 2], stride: 1.59, guardStride: 1, death: 7 },
};

export const DEATH_SECONDS = 0.75;

/** Those whose other way of reaching you has a sheet to itself, and its frames in wind-up, blow and recovery. */
const TRICKS: Partial<Record<SheetId, [number, number, number]>> = { skeleton: [2, 3, 2], bandit: [2, 1, 2], armored: [2, 4, 2], twin: [2, 4, 2] };
export const TRICK_SHEETS = Object.keys(TRICKS).map((id) => `${id}_trick`);
/** Which of an actor's sheets has this frame. */
export const sheetWith = (e: Entity, frame: string): string => (frame.startsWith('trick_') ? `${sheetOf(e)}_trick` : sheetOf(e));

export function sheetOf(e: Entity): SheetId {
  return e.kind === 'player' ? e.classId : e.type;
}

/** The sheet of one thing in the hands of one class. It has the frames of the class's own sheet, less those where it is out of sight. */
export const heldSheet = (classId: ClassId, base: BaseId): string => `${classId}_${base}`;

/** Every sheet it takes to draw someone. */
export const outfitSheets = (classId: ClassId, gear: Gear): string[] => [classId, heldSheet(classId, gear.weapon.base), heldSheet(classId, gear.offhand.base)];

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
  if (e.action === 'call') return `call_${d}_${Math.floor(e.actionTime * 5) % 2}`;
  if (e.action === 'sunk' || e.action === 'rise' || e.action === 'sink' || e.action === 'vanish') return `idle_${d}_0`;
  if (e.action === 'roar') return `attack2_${d}_${1 + (Math.floor(e.actionTime * 9) % 2)}`;
  if (e.action === 'stagger') return `hurt_${d}_0`;

  if (e.kind === 'player' && e.action === 'charge') return `heavy_${d}_${e.actionTime < kitOf(e).chargeTime * 0.7 ? 0 : 1}`;
  if (e.kind === 'player' && e.action === 'skill') {
    const { phase, progress } = attackPhase(kitOf(e).skill!, e.actionTime);
    return `skill_${d}_${phase === 'windup' ? 0 : phase === 'active' ? 1 : progress < 0.5 ? 2 : 3}`;
  }
  if (e.kind === 'player' && e.action === 'drink') return `drink_${d}_${e.actionTime < 0.22 || e.actionTime > kitOf(e).flask.duration - 0.15 ? 0 : 1 + (Math.floor(e.actionTime * 6) % 2)}`;

  if (e.kind === 'player' && e.action === 'roll') {
    if (CLASSES[e.classId].roll.step) return `walk_${d}_1`; // there is not much of them to see
    const n = 7;
    return `roll_${d}_${Math.min(n - 1, Math.floor((e.actionTime / kitOf(e).roll.duration) * n))}`;
  }

  if (e.action === 'attack') {
    const { phase, progress } = attackPhase(attackOf(e), e.actionTime);
    // The anchor: hauled back, let go, hauled in. While it goes round, so does he.
    if (e.kind === 'enemy' && attackOf(e).shape === 'whirl') {
      if (phase === 'windup') return `throw_${d}_${progress < 0.5 ? 0 : 1}`;
      if (phase === 'active') return `spin_${d}_${Math.floor(progress * 16) % 8}`;
      return `throw_${d}_${progress < 0.5 ? 3 : 4}`;
    }
    if (e.kind === 'enemy' && attackOf(e).shape === 'throw') {
      return `throw_${d}_${phase === 'windup' ? (progress < 0.5 ? 0 : 1) : phase === 'active' ? 2 : progress < 0.35 ? 3 : 4}`;
    }
    const trick = e.kind === 'enemy' && e.move > 0 ? TRICKS[sheetOf(e)] : undefined;
    if (trick) {
      const [windup, blow, recover] = trick;
      if (phase === 'windup') return `trick_${d}_${progress < 0.4 ? 0 : 1}`;
      if (phase === 'recovery') return `trick_${d}_${windup + blow + (progress < 0.45 ? 0 : recover - 1)}`;
      // Legs go by the ground covered, everything else by the clock.
      return `trick_${d}_${windup + (sheetOf(e) === 'armored' || sheetOf(e) === 'twin' ? Math.floor((e.walked / 1.7) * blow) % blow : Math.min(blow - 1, Math.floor(progress * blow)))}`;
    }
    // The warlord's charge: two frames crouched, four running, two pulling up.
    if (e.kind === 'enemy' && e.type === 'warlord' && attackOf(e).shape === 'charge') {
      if (phase === 'windup') return `attack3_${d}_${progress < 0.35 ? 0 : 1}`;
      if (phase === 'active') return `attack3_${d}_${2 + (Math.floor((e.walked / 2.3) * 4) % 4)}`;
      return `attack3_${d}_${progress < 0.6 ? 6 : 7}`;
    }
    const [windup, blow, recover] = sheet.swing;
    const pick = (n: number) => Math.min(n - 1, Math.floor(progress * n));
    const i = phase === 'windup' ? pick(windup) : phase === 'active' ? windup + pick(blow) : windup + blow + pick(recover);
    // The knight alternates a forehand and a backhand cut.
    const clip = e.kind === 'player' && e.heavy ? 'heavy' : e.kind === 'enemy' && (e.type === 'warlord' || e.type === 'bonecaller') && e.move > 0 ? 'attack2' : e.kind === 'player' && !sheet.single && e.combo % 2 === 0 ? 'attack2' : 'attack1';
    return `${clip}_${d}_${i}`;
  }

  if (e.kind === 'player' && e.parried > 0) return `parry_${d}_${e.parried > 0.14 ? 0 : 1}`;

  if (e.action === 'block') {
    if (e.moving) return `blockwalk_${d}_${Math.floor((e.walked / sheet.guardStride) * 8) % 8}`;
    return `block_${d}_${Math.floor(seconds * 1.6) % 2}`;
  }

  const steps = sheet.steps ?? 8;
  if (e.moving) return `walk_${d}_${Math.floor((e.walked / sheet.stride) * steps) % steps}`;
  return `idle_${d}_${Math.floor(seconds * 2.6 + e.id * 1.7) % 4}`;
}
