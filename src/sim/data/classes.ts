import type { ClassId } from '../types';

/** A melee attack. Times are in seconds, distances in metres, angles in radians. */
export interface AttackDef {
  windup: number;
  active: number;
  recovery: number;
  damage: number;
  /** Measured from the attacker's centre to the near edge of the target. */
  reach: number;
  /** Total width of the swing. */
  arc: number;
  /** Knockback speed given to the target. */
  knockback: number;
  /** How quickly it breaks an enemy's poise. */
  poise: number;
  /** Stamina the defender loses when blocking it. */
  blockCost: number;
  /** Staggers whoever it hits, and leaves less time to parry it. */
  heavy?: boolean;
  /** Goes through armour as if it were not there. */
  pierce?: boolean;
  /** Looses a bolt at this speed, metres per second, instead of swinging. */
  ranged?: number;
  /**
   * arc (the default): a swing in front of the attacker, `reach` long and `arc` wide.
   * slam:   a circle of radius `reach` whose middle is `ahead` metres in front.
   * whirl:  a weight on a chain, `ahead` metres out, goes round `turns` times.
   * throw:  the same weight flies `ahead` metres out at `speed`, and is dragged back.
   * charge: the attacker runs forward at `speed` and hits whoever is in the way.
   */
  shape?: 'arc' | 'slam' | 'charge' | 'whirl' | 'throw';
  turns?: number;
  ahead?: number;
  speed?: number;
  /** Too much for any shield to turn aside. */
  noParry?: boolean;
}

/** Times in seconds, speed in metres per second. */
export interface RollDef {
  duration: number;
  /** Nothing can hit you between these two moments. */
  safeFrom: number;
  safeTo: number;
  speed: number;
  stamina: number;
}

export interface FlaskDef {
  count: number;
  /** Fraction of full health restored. */
  heal: number;
  duration: number;
  /** When, during the drink, the health comes back. Until then a hit spills nothing but undoes it. */
  at: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  speed: number;
  blockSpeed: number;
  radius: number;
  attack: AttackDef;
  attackStamina: number;
  heavyAttack: AttackDef;
  /** Paid on top of the ordinary cost when the heavy blow is let go. */
  heavyStamina: number;
  /** How long the button must be held, beyond the wind-up. */
  chargeTime: number;
  roll: RollDef;
  flask: FlaskDef;
  /** Total angle in front of the player that the shield covers. */
  shieldArc: number;
  /** A blow landing this soon after the shield comes up is parried, in seconds. */
  parryWindow: number;
  /** The same, against a heavy weapon. */
  parryWindowHeavy: number;
}

const deg = Math.PI / 180;

/** Add a class here; the simulation reads everything about a player from its entry. */
export const CLASSES: Record<ClassId, ClassDef> = {
  knight: {
    id: 'knight',
    name: 'Knight',
    maxHp: 120,
    maxStamina: 100,
    staminaRegen: 34,
    speed: 3.7,
    blockSpeed: 1.8,
    radius: 0.34,
    attack: {
      windup: 0.15,
      active: 0.12,
      recovery: 0.24,
      damage: 24,
      reach: 1.55,
      arc: 140 * deg,
      knockback: 5,
      poise: 40,
      blockCost: 0,
    },
    attackStamina: 14,
    heavyAttack: {
      windup: 0.09,
      active: 0.13,
      recovery: 0.42,
      damage: 60,
      reach: 1.75,
      arc: 100 * deg,
      knockback: 8,
      poise: 130,
      blockCost: 0,
      pierce: true,
    },
    heavyStamina: 20,
    chargeTime: 0.6,
    roll: { duration: 0.5, safeFrom: 0.04, safeTo: 0.36, speed: 7.6, stamina: 26 },
    flask: { count: 3, heal: 0.45, duration: 1.05, at: 0.7 },
    shieldArc: 160 * deg,
    parryWindow: 0.22,
    parryWindowHeavy: 0.14,
  },
};
