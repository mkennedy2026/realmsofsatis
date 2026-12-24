import type { EnemyTypeId } from '../types';
import type { AttackDef } from './classes';

export interface EnemyDef {
  id: EnemyTypeId;
  name: string;
  maxHp: number;
  speed: number;
  radius: number;
  /** How far it notices a player it can see. */
  sight: number;
  attack: AttackDef;
  weapon: 'sword' | 'axe' | 'greatsword';
  /** Pause between attacks, [min, max] seconds. */
  cooldown: [number, number];
  /** Poise damage it takes before staggering. */
  poise: number;
  stagger: number;
  /** Forward speed while the blow lands, and how fast it creeps in while winding up. */
  lunge: number;
  creep: number;
  /** Fraction of damage stopped by armour when hit from the front. */
  frontArmor: number;
  /** How fast it can turn while winding up, radians per second. */
  turnRate: number;
  /**
   * rush:     comes straight at you and swings.
   * skirmish: circles, darts in, strikes and backs away.
   * heavy:    walks you down and hits very hard, slowly.
   */
  style: 'rush' | 'skirmish' | 'heavy';
}

const deg = Math.PI / 180;

export const ENEMIES: Record<EnemyTypeId, EnemyDef> = {
  skeleton: {
    id: 'skeleton',
    name: 'Skeleton',
    maxHp: 44,
    speed: 2.5,
    radius: 0.3,
    sight: 7.5,
    attack: { windup: 0.42, active: 0.12, recovery: 0.5, damage: 10, reach: 1.3, arc: 90 * deg, knockback: 3, poise: 0, blockCost: 16 },
    weapon: 'sword',
    cooldown: [0.6, 1.3],
    poise: 45,
    stagger: 0.38,
    lunge: 1.8,
    creep: 0.4,
    frontArmor: 0,
    turnRate: 5,
    style: 'rush',
  },
  bandit: {
    id: 'bandit',
    name: 'Bandit',
    maxHp: 72,
    speed: 3.4,
    radius: 0.32,
    sight: 8.5,
    attack: { windup: 0.36, active: 0.11, recovery: 0.34, damage: 14, reach: 1.35, arc: 100 * deg, knockback: 3.5, poise: 0, blockCost: 20 },
    weapon: 'axe',
    cooldown: [0.9, 1.8],
    poise: 70,
    stagger: 0.3,
    lunge: 2.6,
    creep: 0.5,
    frontArmor: 0,
    turnRate: 7,
    style: 'skirmish',
  },
  armored: {
    id: 'armored',
    name: 'Armored Knight',
    maxHp: 170,
    speed: 1.9,
    radius: 0.42,
    sight: 8,
    attack: { windup: 0.78, active: 0.16, recovery: 0.95, damage: 30, reach: 1.8, arc: 160 * deg, knockback: 7, poise: 0, blockCost: 55 },
    weapon: 'greatsword',
    cooldown: [0.7, 1.4],
    poise: 100,
    stagger: 0.55,
    lunge: 4.2,
    creep: 0.9,
    frontArmor: 0.35,
    turnRate: 2.6,
    style: 'heavy',
  },
};
