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
   * cast:   touches nobody itself: what it `leaves` does the harm.
   * charge: the attacker runs forward at `speed` and hits whoever is in the way.
   */
  shape?: 'arc' | 'slam' | 'charge' | 'whirl' | 'throw' | 'cast';
  turns?: number;
  ahead?: number;
  speed?: number;
  /** Before a charge: how fast the attacker is already coming on while gathering himself for it. */
  run?: number;
  /** A charge that is a jump: as fast and far as it takes to land on the other, up to `speed`. */
  pounce?: boolean;
  /** Too much for any shield to turn aside. */
  noParry?: boolean;
  /** How much of a foe's armour it ignores, 0..1. Maces and hammers. */
  crush?: number;
  /** What a foe's blow leaves on the ground: see Hazard. */
  leaves?: 'cinders' | 'charge' | 'vent' | 'shock';
  /** Leaves a foe's armour standing open while it recovers. */
  opens?: boolean;
  /** For a ranged foe: how many it lets fly at once, side by side. */
  fan?: number;
  /** For things that fly: goes on through whoever it hits. */
  through?: boolean;
  /** For things that fly: goes off where it stops, over this radius. */
  blast?: number;
}

/** Times in seconds, speed in metres per second. */
export interface RollDef {
  duration: number;
  /** Nothing can hit you between these two moments. */
  safeFrom: number;
  safeTo: number;
  speed: number;
  stamina: number;
  /** Not a roll at all: gone from one place and there in another. */
  step?: boolean;
}

/** What the shield button does for a class that carries no shield. The blow goes out all at once. */
export interface SkillDef extends AttackDef {
  /** Seconds before it can be used again. */
  rest: number;
  stamina: number;
  /** raise strikes nobody: it brings one of the dead up to serve. */
  weapon: 'kick' | 'ward' | 'raise';
  /** Seconds for which whoever it touches is slowed. */
  chill?: number;
}

export interface FlaskDef {
  count: number;
  /** Fraction of full health restored. */
  heal: number;
  duration: number;
  /** When, during the drink, the health comes back. Until then a hit spills nothing but undoes it. */
  at: number;
  /**
   * A prayer rather than a drink. It mends every ally this near, raises the
   * fallen among them, and makes ordinary foes within `awe` metres reel.
   */
  prayer?: { reach: number; awe: number; raise: number };
}

export interface ClassDef {
  id: ClassId;
  name: string;
  /** One line for the menu. */
  note: string;
  /** What each button does, for the controls and the touch pad. */
  moves: Record<'attack' | 'block' | 'dodge' | 'drink', { pad: string; help: string }>;
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  speed: number;
  blockSpeed: number;
  radius: number;
  attack: AttackDef;
  /** What its swing or shot is, for the ear. */
  weapon: 'sword' | 'mace' | 'bow' | 'staff';
  attackStamina: number;
  heavyAttack: AttackDef;
  /** Paid on top of the ordinary cost when the heavy blow is let go. */
  heavyStamina: number;
  /** How long the button must be held, beyond the wind-up. */
  chargeTime: number;
  roll: RollDef;
  flask: FlaskDef;
  /** Takes the place of the shield. */
  skill?: SkillDef;
  /** Health that a parry gives back, to the one who made it and to allies beside them. */
  parryHeal?: number;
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
    note: 'Sword and shield. Quick to parry, and hard to put down.',
    moves: {
      attack: { pad: 'STRIKE', help: 'strike, or hold for a heavy blow' },
      block: { pad: 'SHIELD', help: 'shield, or parry just as a blow lands' },
      dodge: { pad: 'ROLL', help: 'roll' },
      drink: { pad: 'DRINK', help: 'drink a flask' },
    },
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
    weapon: 'sword',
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
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    note: 'Mace, shield and prayer. Slower than a knight, but armour minds a mace, and a prayer mends everyone near.',
    moves: {
      attack: { pad: 'STRIKE', help: 'strike, or hold to smite the ground' },
      block: { pad: 'SHIELD', help: 'shield, or parry just as a blow lands, which mends you' },
      dodge: { pad: 'ROLL', help: 'roll' },
      drink: { pad: 'PRAY', help: 'pray: heal, and drive back whoever is near' },
    },
    maxHp: 130,
    maxStamina: 95,
    staminaRegen: 31,
    speed: 3.45,
    blockSpeed: 1.7,
    radius: 0.34,
    attack: {
      windup: 0.19,
      active: 0.12,
      recovery: 0.29,
      damage: 25,
      reach: 1.45,
      arc: 120 * deg,
      knockback: 5,
      poise: 52,
      blockCost: 0,
      crush: 0.5,
    },
    weapon: 'mace',
    attackStamina: 15,
    heavyAttack: {
      windup: 0.12,
      active: 0.1,
      recovery: 0.5,
      damage: 50,
      shape: 'slam',
      ahead: 1.05,
      reach: 1.45,
      arc: 0,
      knockback: 8,
      poise: 140,
      blockCost: 0,
      pierce: true,
    },
    heavyStamina: 24,
    chargeTime: 0.7,
    roll: { duration: 0.54, safeFrom: 0.05, safeTo: 0.36, speed: 6.8, stamina: 28 },
    flask: { count: 3, heal: 0.42, duration: 1.3, at: 0.85, prayer: { reach: 6, awe: 2.8, raise: 0.4 } },
    parryHeal: 9,
    shieldArc: 170 * deg,
    parryWindow: 0.19,
    parryWindowHeavy: 0.12,
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    note: 'Fire from a distance, and no armour at all. Keep the crowd back with cold, or be elsewhere.',
    moves: {
      attack: { pad: 'EMBER', help: 'throw an ember, or hold for a ball of fire' },
      block: { pad: 'WARD', help: 'a ring of cold that throws back and slows' },
      dodge: { pad: 'STEP', help: 'step out of the world, and back in further on' },
      drink: { pad: 'DRINK', help: 'drink a flask' },
    },
    maxHp: 90,
    maxStamina: 110,
    staminaRegen: 30,
    speed: 3.6,
    blockSpeed: 3.6,
    radius: 0.32,
    attack: { windup: 0.22, active: 0.05, recovery: 0.23, damage: 22, ranged: 13, reach: 10, arc: 0, knockback: 2.5, poise: 24, blockCost: 0 },
    weapon: 'staff',
    attackStamina: 14,
    heavyAttack: { windup: 0.1, active: 0.05, recovery: 0.45, damage: 58, ranged: 10, reach: 9, blast: 1.75, arc: 0, knockback: 8, poise: 120, blockCost: 0, pierce: true },
    heavyStamina: 28,
    chargeTime: 0.75,
    roll: { duration: 0.3, safeFrom: 0, safeTo: 0.27, speed: 16.5, stamina: 32, step: true },
    flask: { count: 3, heal: 0.45, duration: 1.05, at: 0.7 },
    skill: { weapon: 'ward', windup: 0.2, active: 0.05, recovery: 0.33, damage: 8, reach: 2.5, arc: Math.PI * 2, knockback: 10, poise: 55, blockCost: 0, pierce: true, stamina: 30, rest: 3.2, chill: 2.8 },
    shieldArc: 0,
    parryWindow: 0,
    parryWindowHeavy: 0,
  },
  archer: {
    id: 'archer',
    name: 'Archer',
    note: 'A longbow and quick feet. A full draw goes through armour, and through whoever stands behind it.',
    moves: {
      attack: { pad: 'SHOOT', help: 'shoot, or hold to draw an arrow that goes through' },
      block: { pad: 'KICK', help: 'kick someone off you' },
      dodge: { pad: 'ROLL', help: 'roll, further and more cheaply than most' },
      drink: { pad: 'DRINK', help: 'drink a flask' },
    },
    maxHp: 85,
    maxStamina: 100,
    staminaRegen: 34,
    speed: 3.8,
    blockSpeed: 3.8,
    radius: 0.32,
    attack: { windup: 0.24, active: 0.05, recovery: 0.27, damage: 18, ranged: 19, reach: 13, arc: 0, knockback: 2, poise: 22, blockCost: 0 },
    weapon: 'bow',
    attackStamina: 12,
    heavyAttack: { windup: 0.06, active: 0.05, recovery: 0.42, damage: 64, ranged: 27, reach: 17, through: true, arc: 0, knockback: 6, poise: 110, blockCost: 0, pierce: true },
    heavyStamina: 20,
    chargeTime: 0.7,
    roll: { duration: 0.46, safeFrom: 0.03, safeTo: 0.34, speed: 8.9, stamina: 20 },
    flask: { count: 3, heal: 0.45, duration: 1.05, at: 0.7 },
    skill: { weapon: 'kick', windup: 0.13, active: 0.06, recovery: 0.25, damage: 9, reach: 1.25, arc: 110 * deg, knockback: 11, poise: 70, blockCost: 0, pierce: true, stamina: 18, rest: 1.8 },
    shieldArc: 0,
    parryWindow: 0,
    parryWindowHeavy: 0,
  },
  warlock: {
    id: 'warlock',
    name: 'Warlock',
    note: 'A dark wizard who binds the dead. Frail, so let the dead stand in front.',
    moves: {
      attack: { pad: 'HEX', help: 'throw a shadow bolt, or hold for one that drinks life' },
      block: { pad: 'RAISE', help: 'raise one of the dead to fight for you' },
      dodge: { pad: 'STEP', help: 'step through shadow' },
      drink: { pad: 'DRINK', help: 'drink a flask' },
    },
    maxHp: 90,
    maxStamina: 105,
    staminaRegen: 30,
    speed: 3.55,
    blockSpeed: 3.55,
    radius: 0.32,
    attack: { windup: 0.32, active: 0.05, recovery: 0.35, damage: 22, ranged: 12, reach: 10, arc: 0, knockback: 2, poise: 20, blockCost: 0 },
    weapon: 'staff',
    attackStamina: 14,
    heavyAttack: { windup: 0.16, active: 0.05, recovery: 0.55, damage: 56, ranged: 11, reach: 9, through: true, arc: 0, knockback: 5, poise: 100, blockCost: 0, pierce: true },
    heavyStamina: 24,
    chargeTime: 0.75,
    roll: { duration: 0.32, safeFrom: 0, safeTo: 0.28, speed: 14.5, stamina: 30, step: true },
    flask: { count: 3, heal: 0.45, duration: 1.05, at: 0.7 },
    skill: { weapon: 'raise', windup: 0.34, active: 0.05, recovery: 0.34, damage: 0, reach: 0, arc: 0, knockback: 0, poise: 0, blockCost: 0, stamina: 30, rest: 6 },
    shieldArc: 0,
    parryWindow: 0,
    parryWindowHeavy: 0,
  },
};

export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
