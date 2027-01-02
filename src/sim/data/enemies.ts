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
  /** For foes with several attacks; EnemyState.move says which. The first is `attack`. */
  moves?: AttackDef[];
  weapon: 'sword' | 'axe' | 'greatsword' | 'crossbow' | 'jaws' | 'hook' | 'cutlass';
  /** Pause between attacks, [min, max] seconds. */
  cooldown: [number, number];
  /** Poise damage it takes before staggering. */
  poise: number;
  stagger: number;
  /** How long it reels after being parried. */
  parryStagger: number;
  /** Forward speed while the blow lands, and how fast it creeps in while winding up. */
  lunge: number;
  creep: number;
  /** Fraction of damage stopped by armour when hit from the front. */
  frontArmor: number;
  /** How fast it can turn while winding up, radians per second. */
  turnRate: number;
  /**
   * rush:     comes straight at you and swings.
   * pack:     spreads out round you with the others of its kind.
   * skirmish: circles, darts in, strikes and backs away.
   * heavy:    holds its post, and hits very hard, slowly.
   * archer:   keeps away and shoots.
   * lurker:   keeps to the water.
   * boss:     holds one room, picks between its attacks, and enrages at half health.
   * captain:  a boss who vanishes and appears behind you, with a ship's guns to call on.
   * caller:   a boss who keeps away, throws bones, and has the dead do the rest.
   * thief:    wants no part of it, and is gone if you are slow.
   * sapper:   works in close, and lobs a blasting charge at whoever keeps away.
   * hound:    lopes round you out of reach, and springs through you.
   * burrower: keeps off and spits shards, and goes to ground when you get to it.
   * sentinel: a statue until you are close, and then nothing turns it aside.
   * delver:   a boss who comes up under your feet, and drills at you across the room.
   * king:     a boss in three stages, the last of which has to be broken open.
   */
  style: 'rush' | 'pack' | 'lurker' | 'skirmish' | 'heavy' | 'archer' | 'boss' | 'captain' | 'caller' | 'thief' | 'sapper' | 'hound' | 'burrower' | 'sentinel' | 'delver' | 'king';
  /** Another way of reaching someone who will not come near. */
  trick?: TrickDef;
  /** Has a health bar of its own, and never leaves its room. The way down opens when the one in the hall falls. */
  boss?: boolean;
  /** What a boss is called besides his name, and how many seconds his entrance takes. */
  epithet?: string;
  intro?: number;
  /** Waits under water if it starts there. */
  lurks?: boolean;
  /** Not slowed by water. */
  seaborn?: boolean;
  /** Fraction of a shove that moves it. */
  heft?: number;
  /** Nothing but a parry staggers it: not blows, cold or skills. */
  steadfast?: boolean;
  /** How fast a boss wheels between blows, radians per second. */
  pivot?: number;
  /**
   * How readily it leaves one attacker for another: the other's recent damage must beat `margin`, plus `lead` times
   * the present target's, and `rest` seconds must pass before it changes again. Others use the ordinary temper.
   */
  attention?: { margin: number; lead: number; rest: number };
}

export interface TrickDef {
  /** Which of its moves. */
  move: number;
  /** How far off the target must be, metres. */
  from: number;
  to: number;
  /** How likely, each time it thinks of it. Someone backing away makes it nearly certain. */
  odds: number;
  /** Seconds before it can do it again. */
  wait: [number, number];
  /** Only if something has hurt it lately. */
  provoked?: boolean;
  /** Done from where it stands guard, to someone who will not come. */
  posted?: boolean;
}

const deg = Math.PI / 180;

/** A skeleton's running leap, a mimic's, a bandit's thrown hatchet, and an armoured knight putting his shoulder down. */
const LEAP: AttackDef = { windup: 0.46, active: 0.44, recovery: 0.72, damage: 12, shape: 'charge', speed: 13.5, run: 1.4, pounce: true, reach: 0.3, arc: 0, knockback: 5, poise: 0, blockCost: 24 };
const POUNCE: AttackDef = { ...LEAP, windup: 0.5, damage: 22, knockback: 6, blockCost: 32 };
const HURL: AttackDef = { windup: 0.55, active: 0.08, recovery: 0.6, damage: 12, reach: 8, arc: 4 * deg, knockback: 3, poise: 0, blockCost: 14, ranged: 10.5 };
const SHOULDER: AttackDef = { windup: 0.8, active: 0.85, recovery: 1, damage: 26, shape: 'charge', speed: 10.5, run: 0.8, reach: 0.2, arc: 0, knockback: 9, poise: 0, blockCost: 55, heavy: true, noParry: true };

/** A magma hound springing clean through where you stand. */
const SPRING: AttackDef = { ...LEAP, windup: 0.42, active: 0.4, recovery: 0.45, damage: 13, blockCost: 22, leaves: 'cinders' };

/** A deep miner's blasting charge, and a furnace guard throwing its door open. */
const LOB: AttackDef = { windup: 0.6, active: 0.08, recovery: 0.6, damage: 0, shape: 'cast', reach: 0, arc: 0, knockback: 0, poise: 0, blockCost: 0, leaves: 'charge' };
const VENT: AttackDef = { windup: 0.7, active: 0.2, recovery: 1.15, damage: 0, shape: 'cast', reach: 0, arc: 0, knockback: 0, poise: 0, blockCost: 0, leaves: 'vent', opens: true };

/** What a bolt does to a foe when a parry sends it back. */
export const RETURNED_BOLT: AttackDef = { windup: 0, active: 0, recovery: 0, damage: 45, reach: 0, arc: 0, knockback: 5, poise: 60, blockCost: 0 };

/** What a wraith throws. It does as much as a skeleton's sword, before anything is made of either. */
export const WRAITH_BOLT: AttackDef = { windup: 0.5, active: 0.08, recovery: 0.45, damage: 10, reach: 8, arc: 4 * deg, knockback: 2, poise: 0, blockCost: 0, ranged: 11 };

const HAMMER_SWEEP: AttackDef = { windup: 0.72, active: 0.18, recovery: 0.72, damage: 30, reach: 2.35, arc: 200 * deg, knockback: 8, poise: 0, blockCost: 50, heavy: true };
const HAMMER_SLAM: AttackDef = { windup: 1, active: 0.12, recovery: 1.15, damage: 42, shape: 'slam', ahead: 2, reach: 1.75, arc: 0, knockback: 10, poise: 0, blockCost: 200, heavy: true, noParry: true };
const HAMMER_CHARGE: AttackDef = { windup: 0.85, active: 0.95, recovery: 0.9, damage: 32, shape: 'charge', speed: 9.5, reach: 0.25, arc: 0, knockback: 11, poise: 0, blockCost: 70, heavy: true, noParry: true };
/** A cut of the cutlass, the anchor swung round on its chain, and the anchor thrown to drag you in. */
const CUTLASS: AttackDef = { windup: 0.62, active: 0.15, recovery: 0.5, damage: 18, reach: 2, arc: 150 * deg, knockback: 4, poise: 0, blockCost: 24 };
const ANCHOR_WHIRL: AttackDef = { windup: 0.85, active: 1.35, recovery: 0.8, damage: 20, shape: 'whirl', turns: 2, ahead: 2.75, reach: 0.5, arc: 0, knockback: 7, poise: 0, blockCost: 60, heavy: true, noParry: true };
const ANCHOR_THROW: AttackDef = { windup: 0.75, active: 0.5, recovery: 1.1, damage: 28, shape: 'throw', ahead: 8, speed: 16, reach: 0.5, arc: 0, knockback: -13, poise: 0, blockCost: 55, heavy: true, noParry: true };
/** Indexes into the Dutchman's moves. */
export const CUT = 0;
export const WHIRL = 1;
export const THROW = 2;

/** The bonecaller's sickle, and a handful of bones. */
const SICKLE: AttackDef = { windup: 0.5, active: 0.14, recovery: 0.6, damage: 20, reach: 2, arc: 210 * deg, knockback: 8, poise: 0, blockCost: 34 };
const BONES: AttackDef = { windup: 0.7, active: 0.08, recovery: 0.55, damage: 11, reach: 11, arc: 4 * deg, knockback: 3, poise: 0, blockCost: 14, ranged: 8.5 };
/** Indexes into the bonecaller's moves. */
export const REAP = 0;
export const FLING = 1;

const TWIN_SWEEP: AttackDef = { windup: 0.7, active: 0.16, recovery: 0.8, damage: 26, reach: 1.9, arc: 170 * deg, knockback: 7, poise: 0, blockCost: 48, heavy: true };

/** The Forgotten Miner's pick, and King Dong's hammer swung level. */
const PICK_SWING: AttackDef = { windup: 0.6, active: 0.15, recovery: 0.6, damage: 22, reach: 2.1, arc: 160 * deg, knockback: 6, poise: 0, blockCost: 36, heavy: true };
/** Run at you with the drill held out in front of him. */
const DRILL_RUN: AttackDef = { windup: 0.95, active: 1.5, recovery: 0.9, damage: 30, shape: 'charge', speed: 8.2, reach: 0.35, arc: 0, knockback: 11, poise: 0, blockCost: 70, heavy: true, noParry: true };
/** The hammer brought down for its ring, and brought down to split the floor. */
const KING_POUND: AttackDef = { windup: 1.1, active: 0.12, recovery: 1.1, damage: 40, shape: 'slam', ahead: 2, reach: 1.8, arc: 0, knockback: 10, poise: 0, blockCost: 200, heavy: true, noParry: true };
const KING_RIFT: AttackDef = { ...KING_POUND, windup: 0.95, recovery: 1.3, damage: 26, reach: 1.4 };
/** Indexes into King Dong's moves. */
export const SWING = 0;
export const POUND = 1;
export const RIFT = 2;
/** Indexes into the miner's moves. */
export const PICK = 0;
export const DRILL = 1;
const KING_SWING: AttackDef = { windup: 0.8, active: 0.18, recovery: 0.8, damage: 30, reach: 2.6, arc: 190 * deg, knockback: 9, poise: 0, blockCost: 52, heavy: true };

/** Indexes into the warlord's moves. */
export const SWEEP = 0;
export const SLAM = 1;
export const CHARGE = 2;

export const ENEMIES: Record<EnemyTypeId, EnemyDef> = {
  skeleton: {
    id: 'skeleton',
    name: 'Skeleton',
    maxHp: 44,
    speed: 2.5,
    radius: 0.3,
    sight: 7.5,
    attack: { windup: 0.42, active: 0.12, recovery: 0.5, damage: 10, reach: 1.3, arc: 90 * deg, knockback: 3, poise: 0, blockCost: 16 },
    trick: { move: 1, from: 2.6, to: 4.8, odds: 0.3, wait: [3, 6] },
    weapon: 'sword',
    cooldown: [0.6, 1.3],
    poise: 45,
    stagger: 0.38,
    parryStagger: 1.3,
    lunge: 1.8,
    creep: 0.4,
    frontArmor: 0,
    turnRate: 5,
    style: 'pack',
  },
  bandit: {
    id: 'bandit',
    name: 'Bandit',
    maxHp: 72,
    speed: 3.4,
    radius: 0.32,
    sight: 8.5,
    attack: { windup: 0.36, active: 0.11, recovery: 0.34, damage: 14, reach: 1.35, arc: 100 * deg, knockback: 3.5, poise: 0, blockCost: 20 },
    trick: { move: 1, from: 3.4, to: 7.5, odds: 0.35, wait: [3.5, 7] },
    weapon: 'axe',
    cooldown: [0.9, 1.8],
    poise: 70,
    stagger: 0.3,
    parryStagger: 1.2,
    lunge: 2.6,
    creep: 0.5,
    frontArmor: 0,
    turnRate: 7,
    style: 'skirmish',
  },
  crossbow: {
    id: 'crossbow',
    name: 'Crossbowman',
    maxHp: 54,
    speed: 2.9,
    radius: 0.32,
    sight: 10,
    attack: { windup: 0.9, active: 0.08, recovery: 1.05, damage: 15, reach: 9.5, arc: 4 * deg, knockback: 3, poise: 0, blockCost: 16, ranged: 13 },
    weapon: 'crossbow',
    cooldown: [0.5, 1.3],
    poise: 40,
    stagger: 0.45,
    parryStagger: 1.2,
    lunge: 0,
    creep: 0,
    frontArmor: 0,
    turnRate: 3.4,
    style: 'archer',
  },
  armored: {
    id: 'armored',
    name: 'Armored Knight',
    maxHp: 170,
    speed: 2.55,
    radius: 0.42,
    sight: 8,
    attack: { windup: 0.78, active: 0.16, recovery: 0.95, damage: 30, reach: 1.8, arc: 160 * deg, knockback: 7, poise: 0, blockCost: 55, heavy: true },
    trick: { move: 1, from: 3, to: 7, odds: 0.8, wait: [4, 6.5], provoked: true },
    weapon: 'greatsword',
    cooldown: [0.7, 1.4],
    poise: 100,
    stagger: 0.55,
    parryStagger: 1.5,
    lunge: 4.2,
    creep: 0.9,
    frontArmor: 0.35,
    turnRate: 4.1,
    style: 'heavy',
  },
  mimic: {
    id: 'mimic',
    name: 'Mimic',
    maxHp: 120,
    speed: 3.1,
    radius: 0.4,
    sight: 9,
    attack: { windup: 0.5, active: 0.14, recovery: 0.6, damage: 24, reach: 1.25, arc: 80 * deg, knockback: 5, poise: 0, blockCost: 30 },
    trick: { move: 1, from: 2.2, to: 4.6, odds: 0.6, wait: [2, 3.5] },
    weapon: 'jaws',
    cooldown: [0.4, 1],
    poise: 90,
    stagger: 0.5,
    parryStagger: 1.6,
    lunge: 5.5,
    creep: 0.3,
    frontArmor: 0,
    turnRate: 4.5,
    style: 'rush',
    heft: 0.5,
  },
  sailor: {
    id: 'sailor',
    name: 'Drowned Sailor',
    maxHp: 66,
    speed: 2.2,
    radius: 0.33,
    sight: 6,
    // The boathook pulls you in.
    attack: { windup: 0.62, active: 0.14, recovery: 0.55, damage: 16, reach: 1.75, arc: 60 * deg, knockback: -5, poise: 0, blockCost: 20 },
    weapon: 'hook',
    cooldown: [0.7, 1.5],
    poise: 80,
    stagger: 0.45,
    parryStagger: 1.4,
    lunge: 1.4,
    creep: 0.5,
    frontArmor: 0,
    turnRate: 4,
    style: 'lurker',
    lurks: true,
    seaborn: true,
  },
  thief: {
    id: 'thief',
    name: 'Thief',
    maxHp: 80,
    speed: 4.5,
    radius: 0.32,
    sight: 9,
    attack: { windup: 0.36, active: 0.11, recovery: 0.34, damage: 8, reach: 1.35, arc: 100 * deg, knockback: 3.5, poise: 0, blockCost: 20 },
    weapon: 'axe',
    cooldown: [1, 2],
    poise: 50,
    stagger: 0.7,
    parryStagger: 1.2,
    lunge: 0,
    creep: 0,
    frontArmor: 0,
    turnRate: 9,
    style: 'thief',
  },
  twin: {
    id: 'twin',
    name: 'The Iron Twins',
    maxHp: 340,
    speed: 2.25,
    radius: 0.44,
    sight: 14,
    attack: TWIN_SWEEP,
    moves: [TWIN_SWEEP, { ...SHOULDER, damage: 24 }],
    trick: { move: 1, from: 3, to: 7.5, odds: 0.45, wait: [4, 7] },
    weapon: 'greatsword',
    cooldown: [0.5, 1.1],
    poise: 130,
    stagger: 0.55,
    parryStagger: 1.4,
    lunge: 4,
    creep: 1,
    frontArmor: 0.3,
    turnRate: 2.8,
    style: 'heavy',
    boss: true,
    epithet: 'Two Blades, One Oath',
    intro: 3.2,
    heft: 0.2,
  },
  bonecaller: {
    id: 'bonecaller',
    name: 'The Bonecaller',
    maxHp: 560,
    speed: 2.6,
    radius: 0.42,
    sight: 14,
    attack: SICKLE,
    moves: [SICKLE, BONES],
    weapon: 'hook',
    cooldown: [0.7, 1.3],
    poise: 150,
    stagger: 0.8,
    parryStagger: 1.5,
    lunge: 3.4,
    creep: 0.8,
    frontArmor: 0,
    turnRate: 4,
    style: 'caller',
    boss: true,
    epithet: 'Shepherd of the Restless Dead',
    intro: 3.4,
    seaborn: true,
    heft: 0.25,
  },
  dutchman: {
    id: 'dutchman',
    name: 'The Flying Dutchman',
    maxHp: 1400,
    speed: 3.24, // Starts at his former enraged pursuit pace; attack movement is separate.
    radius: 0.46,
    sight: 14,
    attack: CUTLASS,
    moves: [CUTLASS, ANCHOR_WHIRL, ANCHOR_THROW],
    weapon: 'cutlass',
    cooldown: [0.8, 1.6],
    poise: 190,
    stagger: 0.8,
    parryStagger: 1.5,
    lunge: 3.6,
    creep: 1,
    frontArmor: 0,
    turnRate: 3,
    style: 'captain',
    boss: true,
    epithet: 'Captain of the Drowned',
    intro: 3.8,
    seaborn: true,
    heft: 0.15,
  },
  warlord: {
    id: 'warlord',
    name: 'The Warlord of Satis',
    maxHp: 900,
    speed: 2.1,
    radius: 0.52,
    sight: 14,
    attack: HAMMER_SWEEP,
    moves: [HAMMER_SWEEP, HAMMER_SLAM, HAMMER_CHARGE],
    weapon: 'greatsword',
    cooldown: [0.7, 1.4],
    poise: 200,
    stagger: 0.9,
    parryStagger: 1.5,
    lunge: 3,
    creep: 0.8,
    frontArmor: 0.2,
    turnRate: 2.7,
    style: 'boss',
    boss: true,
    epithet: 'Breaker of Shields',
    intro: 3,
    heft: 0.12,
  },
  deepminer: {
    id: 'deepminer',
    name: 'Deep Miner',
    maxHp: 74,
    speed: 2.8,
    radius: 0.33,
    sight: 8,
    attack: { windup: 0.46, active: 0.12, recovery: 0.48, damage: 15, reach: 1.4, arc: 80 * deg, knockback: 4, poise: 0, blockCost: 24 },
    trick: { move: 1, from: 3.6, to: 8, odds: 0.5, wait: [4, 7] },
    weapon: 'axe',
    cooldown: [0.8, 1.7],
    poise: 70,
    stagger: 0.35,
    parryStagger: 1.3,
    lunge: 2.4,
    creep: 0.5,
    frontArmor: 0,
    turnRate: 5.5,
    style: 'sapper',
  },
  magmahound: {
    id: 'magmahound',
    name: 'Magma Hound',
    maxHp: 52,
    speed: 4.1,
    radius: 0.34,
    sight: 9.5,
    attack: { windup: 0.34, active: 0.1, recovery: 0.42, damage: 11, reach: 1.15, arc: 70 * deg, knockback: 3, poise: 0, blockCost: 16 },
    trick: { move: 1, from: 2.4, to: 6, odds: 0.75, wait: [2.4, 4.2] },
    weapon: 'jaws',
    cooldown: [0.9, 1.7],
    poise: 45,
    stagger: 0.4,
    parryStagger: 1.3,
    lunge: 3.4,
    creep: 0.8,
    frontArmor: 0,
    turnRate: 7,
    style: 'hound',
  },
  crystalcrawler: {
    id: 'crystalcrawler',
    name: 'Crystal Crawler',
    maxHp: 60,
    speed: 2.6,
    radius: 0.36,
    sight: 9,
    attack: { windup: 0.7, active: 0.08, recovery: 0.8, damage: 10, reach: 8.5, arc: 4 * deg, knockback: 2.5, poise: 0, blockCost: 12, ranged: 9.5, fan: 3 },
    weapon: 'jaws',
    cooldown: [0.9, 1.7],
    poise: 50,
    stagger: 0.45,
    parryStagger: 1.2,
    lunge: 0,
    creep: 0,
    frontArmor: 0.25,
    turnRate: 4,
    style: 'burrower',
  },
  furnaceguard: {
    id: 'furnaceguard',
    name: 'Furnace Guard',
    maxHp: 245,
    speed: 1.8,
    radius: 0.44,
    sight: 8,
    attack: { windup: 0.6, active: 0.16, recovery: 0.74, damage: 28, reach: 1.8, arc: 150 * deg, knockback: 7, poise: 0, blockCost: 52, heavy: true },
    trick: { move: 1, from: 2.4, to: 7, odds: 0.6, wait: [4, 6], posted: true },
    weapon: 'greatsword',
    cooldown: [0.55, 1.05],
    poise: 105,
    stagger: 0.55,
    parryStagger: 1.5,
    lunge: 3.8,
    creep: 0.8,
    frontArmor: 0.5,
    turnRate: 2.5,
    style: 'heavy',
    // Blows in the back do not stop that maul. Turn it aside, or wait for him to open the furnace.
    steadfast: true,
  },
  sentinelstone: {
    id: 'sentinelstone',
    name: 'Stone Sentinel',
    maxHp: 180,
    speed: 1.6,
    radius: 0.46,
    sight: 3.8,
    attack: { windup: 0.95, active: 0.12, recovery: 1.1, damage: 26, shape: 'slam', ahead: 1.1, reach: 1.45, arc: 0, knockback: 8, poise: 0, blockCost: 70, heavy: true, noParry: true, leaves: 'shock' },
    weapon: 'greatsword',
    cooldown: [0.9, 1.7],
    poise: 140,
    stagger: 0.6,
    parryStagger: 1.4,
    lunge: 0,
    creep: 0.3,
    frontArmor: 0.2,
    turnRate: 2.2,
    style: 'sentinel',
    heft: 0.1,
  },
  minerboss: {
    id: 'minerboss',
    name: 'The Forgotten Miner',
    maxHp: 920,
    speed: 2.5,
    radius: 0.5,
    sight: 14,
    attack: PICK_SWING,
    moves: [PICK_SWING, DRILL_RUN],
    weapon: 'greatsword',
    cooldown: [0.8, 1.5],
    poise: 180,
    stagger: 0.8,
    parryStagger: 1.5,
    lunge: 3.2,
    creep: 0.9,
    frontArmor: 0.1,
    turnRate: 3,
    style: 'delver',
    boss: true,
    epithet: 'Last of the Lost Shift',
    intro: 3.6,
    heft: 0.15,
  },
  kingdong: {
    id: 'kingdong',
    name: 'King Dong',
    maxHp: 1200,
    speed: 2.6,
    radius: 0.62,
    sight: 14,
    attack: KING_SWING,
    moves: [KING_SWING, KING_POUND, KING_RIFT],
    weapon: 'greatsword',
    cooldown: [0.8, 1.5],
    poise: 230,
    stagger: 0.8,
    parryStagger: 1.4,
    lunge: 2.8,
    creep: 0.8,
    frontArmor: 0.15,
    turnRate: 2.6,
    pivot: 5.4,
    attention: { margin: 5, lead: 1.1, rest: 0.7 },
    style: 'king',
    boss: true,
    epithet: 'Lord Under the Mountain',
    intro: 4.4,
    heft: 0.06,
  },
};

// The second way each of them has of reaching you. The first is always `attack`.
for (const [id, other] of [['skeleton', LEAP], ['mimic', POUNCE], ['bandit', HURL], ['armored', SHOULDER], ['magmahound', SPRING], ['deepminer', LOB], ['furnaceguard', VENT]] as const) ENEMIES[id].moves = [ENEMIES[id].attack, other];
