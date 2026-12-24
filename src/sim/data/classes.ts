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
  /** Total angle in front of the player that the shield covers. */
  shieldArc: number;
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
    shieldArc: 160 * deg,
  },
};
