/**
 * Everything that describes a running game. All of it is plain JSON: a server can
 * send it to clients, and a client can save and restore it.
 */

import type { Look } from '../meta/characters';
import type { BaseId, StatId, TraitId } from './data/arms';
import type { BoonId } from './data/boons';
import type { NoteId } from './data/notes';
import type { PerkId } from './data/perks';
import type { DifficultyId } from './data/difficulty';
import type { AbilityKind, SkillId } from './data/skills';
import type { RaiseId, Worn } from './data/worn';
import type { CurseId, EliteId } from './data/hazards';
import type { Barrier, ThingKind } from './dungeon/types';

export type PlayerId = string;
export type ClassId = 'knight' | 'paladin' | 'mage' | 'archer' | 'warlock';
export type EnemyTypeId =
  | 'skeleton' | 'bandit' | 'armored' | 'crossbow' | 'warlord' | 'bonecaller' | 'twin' | 'thief' | 'mimic' | 'sailor' | 'dutchman'
  // Dongs Depths
  | 'deepminer' | 'magmahound' | 'crystalcrawler' | 'furnaceguard' | 'sentinelstone' | 'minerboss' | 'kingdong';

export type Slot = 'weapon' | 'offhand';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';

/**
 * One thing that can be held. In a run it is always a plain one of its make; those that differ are from saves made
 * when they could be found.
 */
export interface Item {
  /** Of no use now. Old saves have one. */
  id: number;
  base: BaseId;
  rarity: Rarity;
  name: string;
  weight: number;
  /** How this one compares with an ordinary one of its make, where it differs: 1.1 is a tenth better. */
  rolls: Partial<Record<StatId, number>>;
  traits: { id: TraitId; value: number }[];
}

export type Gear = Record<Slot, Item>;

/** What one player wants to do during one tick. This is all a client ever sends. */
export interface PlayerInput {
  /** Movement on the ground plane, each -1..1. +y is south (down the screen). */
  moveX: number;
  moveY: number;
  /** Direction the player is aiming, radians. 0 = east, PI/2 = south. */
  aim: number;
  /** Tap to strike, hold to charge a heavy blow and let go to land it. */
  attack: boolean;
  /** Held, to stand behind a shield. For a class without one, a press uses its skill. */
  block: boolean;
  /** Pressed. Rolls the way you are moving, or straight ahead. */
  dodge: boolean;
  /** Pressed. Drinks a healing flask. */
  drink: boolean;
  /** Pressed. Uses the ability they have learned and chosen, if they have one. */
  ability: boolean;
  /** Pressed. Opens the chest or door in front of you, or takes what is there. */
  use: boolean;
  /** Which of the offered boons to take: 0, 1 or 2; 3 for none of them but others, if that is allowed; -1 for no answer yet. */
  choose: number;
  /** Nothing is done with a bag any more. It is only allowed until the net and the controls stop sending it. */
  order?: null;
  /**
   * The point under the crosshair of the shoulder view, with its height above the floor: a shot flies from the bow
   * straight through it. Absent in the overhead view, where shots keep to the flat missile height.
   */
  sight?: Sight;
}

/** A point in the air that the player has put the crosshair on. x, y on the floor as everywhere; h metres up. */
export interface Sight {
  x: number;
  y: number;
  h: number;
}

export const NO_INPUT: PlayerInput = { moveX: 0, moveY: 0, aim: 0, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1 };

export type Action =
  | 'idle'
  | 'move'
  | 'attack'
  | 'charge'
  | 'block'
  | 'roll'
  | 'drink'
  /** What a class without a shield does instead of raising one. */
  | 'skill'
  /** The ability from their skill tree. */
  | 'ability'
  | 'kingSpecial'
  | 'roar'
  | 'stagger'
  | 'dead'
  /** Lying in wait, coming out of hiding, and going back under water. */
  | 'sunk'
  | 'rise'
  | 'sink'
  /** The Dutchman: gone into the fog, and calling on his ship. */
  | 'vanish'
  | 'call'
  /** A boss making his entrance: see EnemyState.intro for how much of it is left. */
  | 'intro';

export interface Actor {
  id: number;
  x: number;
  y: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  action: Action;
  /** Seconds spent in the current action. */
  actionTime: number;
  /** How long a stagger lasts. */
  staggerFor: number;
  /** Knockback velocity, metres per second. */
  kx: number;
  ky: number;
  /** Distance walked, which drives the walk cycle on screen. */
  walked: number;
  moving: boolean;
  /** Actors already hit by the current swing, so one swing hits each once. */
  struck: number[];
}

export interface PlayerState extends Actor {
  kind: 'player';
  playerId: PlayerId;
  classId: ClassId;
  /** The selected hero's appearance. Older snapshots may omit it. */
  look?: Look;
  stamina: number;
  maxStamina: number;
  /** Seconds before stamina starts to come back. */
  staminaDelay: number;
  /** Counts swings, to alternate between the two sword cuts. */
  combo: number;
  /** Attack held during the previous tick. */
  attackHeld: boolean;
  /** Attack pressed late in a swing: another follows. */
  attackQueued: boolean;
  /** The swing under way is the charged, heavy one. */
  heavy: boolean;
  /** This swing can still turn into a charge if the button stays down. */
  mayCharge: boolean;
  /** Block held during the previous tick. */
  blockHeld: boolean;
  /** A fresh press of block that has not raised the shield yet. */
  parryArmed: boolean;
  /** This raise of the shield can still turn a blow into a parry. */
  parryOpen: boolean;
  /** Multiplier on the parry window, from the difficulty. */
  parryEase: number;
  /** Seconds before raising the shield can parry again, so mashing does not work. */
  parryRest: number;
  /** Seconds before the skill can be used again. */
  skillRest: number;
  /** What they have learned, each once for every time, and which of it is on the ability button. A new list, never a changed one. */
  skills: readonly SkillId[];
  ability: SkillId | null;
  /** Seconds before the ability can be used again. */
  abilityRest: number;
  abilityHeld: boolean;
  /** An ability asked for a moment too early waits this many seconds. */
  abilityBuffer: number;
  /** Seconds left of whatever their skills have set going. */
  spans: Partial<Record<SkillId, number>>;
  /** The room currently occupied and the rooms in which Unbroken has been spent this level. */
  unbroken?: { room: number; spent: number[] };
  /** The first Long step of the current pair was used. */
  blinkSpent?: boolean;
  /** Metres of recent voluntary movement banked by Windrunner. */
  windrun?: number;
  /** What is left of any harm done to them, after all that shields them this moment. */
  cover: number;
  /** Seconds left of the parrying motion, for show. */
  parried: number;
  /** How fast the legs are carrying them, which builds and dies away rather than changing at once. */
  vx: number;
  vy: number;
  flasks: number;
  /** The most they can carry. */
  flaskCap: number;
  /** The current drink has already done its good. */
  drunk: boolean;
  drinkHeld: boolean;
  useHeld: boolean;
  /** What is in each hand, until the run ends. */
  gear: Gear;
  /** Their suit, what they raise, and what ranks have added, fixed for the run. */
  worn: Worn;
  /** What the chests have given, for this run. */
  boons: BoonId[];
  /** Boons to choose between, while a chest is being decided on. */
  offer: BoonId[] | null;
  /** Choices a chest has given them that wait their turn: behind the one above, or until they are on their feet. */
  owed?: ('gift' | 'power')[];
  /** Coins found and not yet spent. */
  coins: number;
  /** What a cursed chest has done to them, and how many rooms must be cleared before it lifts. */
  curse: { id: CurseId; rooms: number } | null;
  /** Health given to blood altars, which is gone until the run ends. */
  toll: number;
  /** Comforts they have bought. */
  perks: PerkId[];
  /** Who they are bringing back, for how long so far, and their own health as of the last tick of it. */
  raising: { id: number; time: number; hp: number } | null;
  /** Seconds until a paladin's rite can be used again. */
  riteRest: number;
  /** How many times they may still ask for other boons than the ones on offer. */
  rerolls: number;
  /** Boons that may be offered to them, by whatever they have unlocked outside the game. */
  known: BoonId[];
  /** Ordinary blows landed, for the powers that count them. */
  tally: number;
  /** Seconds left in which the next blow, or the next shot, is the better for having dodged. */
  roused: number;
  nocked: number;
  /** Seconds left of the fury that follows a kill. */
  fury: number;
  /** Direction of the current roll. */
  rollDir: number;
  /** Dodge held during the previous tick, so holding it rolls once. */
  dodgeHeld: boolean;
  /** A dodge pressed a moment too early waits this many seconds. */
  dodgeBuffer: number;
}

/** startle: has just noticed you. hold: waits for you to come. flee: has had enough for the moment. */
export type AiMode = 'idle' | 'startle' | 'chase' | 'circle' | 'retreat' | 'hold' | 'flee' | 'return';

export type KingSpecialKind = 'charge' | 'drop' | 'roof' | 'chains' | 'breath' | 'lava';

export interface KingSpecial {
  kind: KingSpecialKind;
  phase: 'warn' | 'active' | 'rest';
  target: number;
  facing: number;
  restAt?: number;
  airborne?: true;
  chains?: { target: number; x: number; y: number; meet: number; caught: boolean; tried: boolean }[];
}

export interface EnemyState extends Actor {
  special?: KingSpecial | null;
  specialIn?: number;
  lastSpecial?: KingSpecialKind;
  specialsSeen?: number;
  kind: 'enemy';
  /** The player this one is bound to, for a warlock's servant. */
  owner?: number;
  /** Seconds left on an archer's stationary decoy. Not a fighting summon. */
  decoyLeft?: number;
  /** This Warlock servant is the one raised as a Champion. */
  champion?: true;
  /** What sort of servant it is. It is a skeleton underneath, whichever. */
  raise?: RaiseId;
  type: EnemyTypeId;
  roomId: number;
  homeX: number;
  homeY: number;
  mode: AiMode;
  targetId: number | null;
  /** Recent damage threat by attacker, decaying in real simulation time. */
  threat?: { by: number; score: number }[];
  /** Seconds before another voluntary target switch. */
  retargetIn?: number;
  /** Seconds left in the current AI decision. */
  think: number;
  /** Seconds before it may attack again. */
  cooldown: number;
  /** Circling direction. */
  strafe: 1 | -1;
  /** Poise damage soaked up so far; at the limit the enemy staggers. */
  poise: number;
  /** Seconds since it last saw its target. */
  unseen: number;
  /** Which of its attacks is under way, for foes that have several. */
  move: number;
  /** Follow-up blows already made in this flurry. */
  chain: number;
  /** Multiplier on the damage it deals, from the difficulty. */
  might: number;
  /** Seconds until the ghost ship fires again. */
  guns: number;
  /** Seconds of slowness left, from a mage's ward or anything else that is cold. */
  chill: number;
  /** Seconds it will go on burning; how many wounds it bleeds from, and for how long; and whose doing that is. */
  burn: number;
  /** Who can spread this burn to one neighbour; null once spent. */
  wildfireBy?: number | null;
  bleed: number;
  bleedFor: number;
  hurtBy: number;
  /** Seconds of weaker blows, and of running from the players, that a warlock has put on it. */
  weak: number;
  dread: number;
  /** Remaining time before Terror can force another retreat. */
  terrorRest?: number;
  /** The Doom curse can be detonated by any finishing blow. */
  doom?: { by: number; left: number } | null;
  /**
   * Seconds left of the entrance being made in its room, 0 when there is none. Everyone in the room has the same,
   * the boss and those who stand by him alike, and none of them does anything until it is over.
   */
  intro: number;
  /** A boss below half health. */
  enraged: boolean;
  /** For a boss who fights in stages, which one he is in, from 1. 0 for everyone else. */
  stage: number;
  /** His core glows in the final stage. */
  molten: boolean;
  /** Seconds before King Dong can replace a defeated guard wave; absent before the first wave. */
  guardReturnsIn?: number;
  /** Time until the next second-half lava volley. */
  lavaIn?: number;
  /** How fast it goes in the jump it is about to make, which depends on how far off you are. */
  burst: number;
  /** Seconds before it may use its other way of reaching you. */
  trick: number;
  /** Seconds for which it will follow whoever hurt it out of its own room. */
  grudge: number;
  /** It has run away once, and will not again. */
  fled: boolean;
  /** One of the few that are worse than the rest. */
  elite: EliteId | null;
  /** Someone nearby is taking half of what is done to it. */
  warded: boolean;
  /** Raised in the middle of a fight. It has nothing on it, or there would be no end to the coin. */
  called: boolean;
  /** Hidden in a room that locks, it comes out with the first (1) or the second (2) half. 0 for everyone else. */
  wave: number;
  /** Where it walks while there is nobody about, and which point it is making for. */
  beat: { x: number; y: number }[] | null;
  leg: number;
}

/** A crossbow bolt or a bandit's hatchet in the air, or what an archer or a mage has let fly. */
export interface Bolt {
  id: number;
  kind: 'bolt' | 'axe' | 'bone' | 'arrow' | 'ember' | 'hex' | 'wave';
  /** The charged kind. */
  heavy: boolean;
  /** Multiplier on the damage it does, and how many more foes it may go on to. */
  might: number;
  bounce: number;
  /** Whom it has already gone through. */
  struck: number[];
  /** Who it belongs to now: a parry makes it the player's. */
  ownerId: number;
  /** Launch point for range-based capstones. */
  origin?: { x: number; y: number };
  /** One of the outer ones of three. It strikes foes, but rings and lights nothing: one shot counts once in a puzzle. */
  aside?: true;
  /** A piercing Black sun can only burst once. */
  burstSpent?: true;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds before it drops. */
  life: number;
  /**
   * A sighted shot's height above the floor and how fast that changes, metres per second. Without them it keeps to
   * the flat missile height, as every foe's does.
   */
  h?: number;
  vh?: number;
  /** Where it last set off from, the bow or a foe it glanced off: nothing is drawn of it further back than this. */
  from?: { x: number; y: number };
}

/** A cannonball on its way down. */
export interface Shell {
  id: number;
  x: number;
  y: number;
  r: number;
  /** Seconds before it lands, and how long it had to begin with. */
  left: number;
  total: number;
  /** Not a cannonball but a body about to burst. */
  body: boolean;
  /** What it does to whoever it lands on, if not what a cannonball does. */
  damage?: number;
  /** A friendly meteor shares the existing falling-shell cue. */
  meteor?: { by: number; origin: { x: number; y: number } };
  /** King Dong has his own falling body; this shell supplies only its shadow. */
  kingDrop?: number;
  /** Roof debris only hurts the party. Damage is already scaled by its caster. */
  kingRock?: number;
  /** A thrown lava glob, before it lands and forms a pool. */
  kingLava?: { by: number; x: number; y: number };
}

/** Something to be used, struck, stood on or pushed. */
export interface Thing {
  id: number;
  kind: ThingKind;
  x: number;
  y: number;
  roomId: number;
  /** Lit, pressed or rung. */
  on: boolean;
  /** Seconds a lamp goes on burning. */
  left: number;
  /** Which of its kind it is: a bell's mark, a station's trade. */
  mark: number;
  /** Players who have had what it gives. */
  used: number[];
  /** It is there for the first of them only. */
  once?: true;
  ware: Ware | null;
  /** A block: how long someone has been leaning on it. */
  push: number;
  /** The puzzle it is a piece of, or -1. */
  of: number;
}

/** Something a merchant sells. */
export type Ware = { price: number } & ({ kind: 'boon'; id: BoonId } | { kind: 'flask' });

export interface PuzzleState {
  solved: boolean;
  /**
   * bells, echo: how many have been rung right. count: how many times it has been struck. floor: 1 while nobody has put a
   * foot wrong. steps: the flag last trodden. pairs: the first slab of a pair. skulls: how many have been laid to rest.
   */
  step: number;
  /**
   * floor: seconds the way across is still shown. echo: seconds of the tune still to play. count: seconds of quiet before the
   * count is taken. ember: seconds the flame has left. wisp: seconds kept company. waves: how far along the waves are.
   */
  left: number;
  /** floor, waves, steps: seconds before the spikes can bite again. echo: seconds of nobody striking. pairs: seconds before two go back. */
  rest: number;
  /** bells: someone has read the order. */
  known: boolean;
  /** echo: how long the tune is now. ember: whose weapon carries the flame. pairs: the second slab. skulls: how many are in hand. wisp: 1 once it has set off. */
  round: number;
  /** Only where there is a prize and no piece of the key: seconds left to do it in, once begun, and whether they ran out. */
  limit?: number;
  failed?: true;
}

/** Ground that does something to whoever stands on it. */
export interface Patch {
  id: number;
  kind: 'fire' | 'ice' | 'holy' | 'rain' | 'snare';
  x: number;
  y: number;
  r: number;
  /** Seconds left, and how long it had. */
  left: number;
  total: number;
  /** The player who laid it. */
  by: number;
  /** Sanctuary uses the holy ground cue but does not harm enemies. */
  sanctuary?: true;
}

/**
 * Ground a foe has made dangerous to the players' side. It shows for `warn` seconds, and only then does harm.
 * cinders: a burning spot.  fissure: a burning crack from x,y to toX,toY.  Both bite twice a second.
 * tremor: something coming up from below: everyone on it, once, the moment the warning is over.
 * shock: a ring spreading from x,y, of which `r` is how far it has got. Everyone once as it passes; a pillar breaks it.
 */
export interface Hazard {
  id: number;
  kind: 'cinders' | 'fissure' | 'tremor' | 'shock';
  /** Whose doing it is. */
  by: number;
  /** A player shock only hits enemies. */
  friendly?: true;
  x: number;
  y: number;
  toX: number;
  toY: number;
  /** How far from the spot or the line it reaches; for a ring, how far out it is by now. */
  r: number;
  /** How fast a ring spreads, metres per second. */
  grows: number;
  /** Seconds before it can hurt; seconds it lasts after that; and how long that was to begin with. */
  warn: number;
  left: number;
  total: number;
  damage: number;
  /** Whom it has hurt already, on this beat. */
  struck: number[];
}

/** What did the damage: a plain blow, a heavy one, a skill, one of the powers, or anything else. */
export type How = 'strike' | 'heavy' | 'skill' | 'power' | 'other';
/** What it was made of, for powers. */
export type Element = 'fire' | 'cold' | 'blood' | 'storm' | 'holy' | 'shadow';

export interface Chest {
  id: number;
  x: number;
  y: number;
  roomId: number;
  /** loot: a gift. arms: a power, or coins and a flask. power: one of the powers. cursed: a good deal of everything, at a price. */
  kind: 'fragment' | 'loot' | 'arms' | 'mimic' | 'power' | 'cursed';
  open: boolean;
  curse: CurseId | null;
}

export interface TrapState {
  /** Which beat it is on, and whom it has already hurt during it. */
  cycle: number;
  struck: number[];
}

export type Entity = PlayerState | EnemyState;

export interface RoomState {
  id: number;
  entered: boolean;
  cleared: boolean;
  /** Its bars are down, until everyone in it is dead. */
  locked: boolean;
  /** The bars have been down before, and do not come down again. */
  sprung: boolean;
  /** Alternate exits are barred while the party is still entering. */
  admitting: boolean;
  /** The first entrant's door, which stays raised until the party is inside. */
  entranceDoor: number | null;
  /** In a party: seconds every living hero has held its gathering stone together. */
  gather?: number;
  /** One of two vaults, and the other has been chosen. */
  shut: boolean;
  /** Its boss has made his entrance, and does not make it again. */
  introduced: boolean;
}

export type Phase = 'playing' | 'victory' | 'defeat';

export interface WorldState {
  tick: number;
  rng: number;
  nextId: number;
  phase: Phase;
  difficulty: DifficultyId;
  players: PlayerState[];
  enemies: EnemyState[];
  /** The warlocks' bound dead. Kept apart, so that nothing counts them among the foes. */
  servants: EnemyState[];
  bolts: Bolt[];
  shells: Shell[];
  patches: Patch[];
  hazards: Hazard[];
  /** Which level of the dungeon this is, from 1, and the seed its map was made from. */
  level: number;
  layout: number;
  chests: Chest[];
  things: Thing[];
  /** One for each puzzle of the map, in the same order. */
  puzzles: PuzzleState[];
  /** Flasks on the floor. A full player's share of one from a chest is kept for them. */
  phials: { id: number; x: number; y: number; tick: number; for?: number }[];
  /** Seeds what they leave, apart from `rng` so that luck and tactics do not sway each other. */
  fortune: number;
  /** Ids of the barriers that no longer stand. */
  opened: number[];
  /** Which barrels and boxes have been broken, by their place among the map's props. */
  smashed: number[];
  /** One for each trap of the map, in the same order. */
  traps: TrapState[];
  /** Pieces of the key found so far. */
  fragments: number;
  /** What the party has learned in this run. */
  xp: number;
  /** How many are in the run, which is what every foe's health is reckoned by. */
  party: number;
  /** Revival stones carried, and whether this level's has been set out. */
  stones: number;
  stonePlaced: boolean;
  /** Everything the party has read, in the order they found it. */
  read: NoteId[];
  exitOpen: boolean;
  rooms: RoomState[];
}

/** Things that happened during a tick, for sound, blood and screen shake. */
export type SimEvent =
  | { type: 'swing'; actorId: number; weapon: 'sword' | 'axe' | 'greatsword' | 'heavy' | 'crossbow' | 'jaws' | 'hook' | 'cutlass' | 'mace' | 'bow' | 'staff' | 'kick' | 'ward' | 'raise' }
  | { type: 'hit'; targetId: number; sourceId: number; damage: number; x: number; y: number; dir: number; armored: boolean; how: How; element?: Element; third?: boolean }
  /** shot: it came through the air. */
  | { type: 'block'; targetId: number; sourceId: number; x: number; y: number; broken: boolean; shot: boolean }
  | { type: 'roll'; actorId: number; x: number; y: number }
  /** Out of the roll and on their feet. */
  | { type: 'rolled'; actorId: number }
  /** A skill has gone out, and struck so many; a smite has met the ground. */
  | { type: 'skill'; actorId: number; struck: number }
  | { type: 'smite'; actorId: number; x: number; y: number }
  /** That smite has met a foe: once for each, however many it met. */
  | { type: 'smitten'; actorId: number; x: number; y: number }
  /** A puzzle with a prize behind it has begun to run out, or has. */
  | { type: 'timed' | 'expired'; puzzle: number }
  /** An ability is begun, and a moment later goes off: where, and how far it reaches. */
  | { type: 'readied'; actorId: number; kind: AbilityKind }
  | { type: 'ability'; actorId: number; kind: AbilityKind; x: number; y: number; r: number; dir: number }
  /** A snare has shut on someone. */
  | { type: 'snapped'; x: number; y: number }
  | { type: 'shot'; actorId: number; kind: Bolt['kind']; heavy: boolean; x: number; y: number; dir: number }
  /** A ball of fire going off, a ring of cold, a circle of prayer. */
  | { type: 'blast' | 'ward' | 'prayer'; actorId: number; x: number; y: number; r: number }
  | { type: 'raised'; actorId: number; x: number; y: number }
  | { type: 'slam'; actorId: number; x: number; y: number }
  /** A boss has gone on to his next stage. */
  | { type: 'stage'; actorId: number; stage: number; x: number; y: number }
  | { type: 'crash'; actorId: number; x: number; y: number }
  | { type: 'enraged'; actorId: number; x: number; y: number }
  | { type: 'boltStopped'; kind: Bolt['kind']; x: number; y: number; dir: number; h?: number }
  /** An arrow has found a foe's head, for harm times `times`; h: how high it struck. */
  | { type: 'headshot'; actorId: number; targetId: number; times: number; x: number; y: number; h: number }
  | { type: 'charged'; actorId: number }
  | { type: 'drink'; actorId: number }
  | { type: 'heal'; actorId: number; amount: number }
  | { type: 'parry'; targetId: number; sourceId: number; x: number; y: number; heavy: boolean }
  /** by: who did it, or -1. */
  | { type: 'death'; actorId: number; by: number; x: number; y: number; dir: number }
  /** Lightning from one place to another; steam, flame or shards going off; ground set alight, frozen or blessed. */
  | { type: 'spark'; x: number; y: number; toX: number; toY: number }
  | { type: 'burst'; kind: 'steam' | 'fire' | 'ice' | 'holy' | 'bone'; x: number; y: number; r: number }
  | { type: 'patch'; kind: Patch['kind']; x: number; y: number; r: number }
  /** A foe has made ground dangerous, and a moment later it begins to do harm. */
  | { type: 'ground' | 'erupted'; kind: Hazard['kind']; x: number; y: number; toX: number; toY: number; r: number }
  | { type: 'alert'; actorId: number }
  | { type: 'roomEntered'; roomId: number }
  /** A boss begins his entrance, which takes so long. actorId: the first of them, if there are two. */
  | { type: 'bossIntro'; roomId: number; actorId: number; seconds: number; x: number; y: number }
  /** mends: the share of their health that everyone standing got back for it. */
  | { type: 'roomCleared'; roomId: number; mends: number }
  /** Someone has picked a flask up off the floor. */
  | { type: 'flask'; actorId: number; x: number; y: number }
  /** The bars come down, and go up again. */
  | { type: 'locked'; roomId: number; barrierIds?: number[]; admitting?: true }
  | { type: 'unlocked'; roomId: number }
  /** The last room anyone could find has been found. */
  | { type: 'explored' }
  | { type: 'rise'; actorId: number; x: number; y: number }
  | { type: 'kingSpecial'; kind: KingSpecialKind; phase: KingSpecial['phase']; actorId: number; x: number; y: number }
  | { type: 'vanished'; actorId: number; x: number; y: number }
  | { type: 'appear'; actorId: number; x: number; y: number }
  | { type: 'broadside'; actorId: number }
  | { type: 'chestOpened'; chestId: number; kind: Chest['kind']; x: number; y: number }
  | { type: 'fragment'; count: number }
  | { type: 'offer'; actorId: number; options: BoonId[] }
  | { type: 'boon'; actorId: number; id: BoonId }
  | { type: 'mimic'; actorId: number; x: number; y: number }
  | { type: 'denied'; actorId: number; why: 'foes' | 'fragments' | 'sealed' | 'late' | 'shut' | 'coins' | 'cursed' | 'blood' | 'whole' | 'begun' | 'stone' | 'flasks' }
  | { type: 'revived'; actorId: number; by: number }
  | { type: 'stone'; actorId: number }
  /** The recipient's player id, or -1 for a payment to the whole standing party. */
  | { type: 'coins'; actorId: number; amount: number; x: number; y: number }
  /** What a foe or a puzzle has taught, and where. */
  | { type: 'xp'; amount: number; x: number; y: number }
  | { type: 'bought'; actorId: number; thing: number; ware: Ware }
  | { type: 'cursed' | 'lifted'; actorId: number; id: CurseId }
  /** A power lies here for the taking. */
  | { type: 'relic'; x: number; y: number }
  | { type: 'bled'; actorId: number; amount: number }
  | { type: 'drank'; actorId: number; x: number; y: number }
  | { type: 'station'; actorId: number; mark: number }
  /** Puzzles: a lamp takes, a bell rings, a plate goes down or up, a block moves, the way is shown, a foot is put wrong, it comes undone, it is done. */
  | { type: 'lit' | 'rung' | 'pressed' | 'released' | 'shoved' | 'turned' | 'crumbled' | 'gathered' | 'seated' | 'kindled' | 'doused' | 'woke'; thing: number; mark: number; x: number; y: number }
  | { type: 'shown' | 'misstep' | 'undone' | 'solved' | 'restored'; puzzle: number; x: number; y: number }
  | { type: 'scrap'; actorId: number; puzzle: number; mark: number }
  | { type: 'tablet'; actorId: number; puzzle: number }
  /** A thief has got away. */
  | { type: 'escaped'; actorId: number; x: number; y: number }
  | { type: 'barrierOpened'; id: number; kind: Barrier['kind']; x: number; y: number }
  | { type: 'note'; actorId: number; id: NoteId; fresh: boolean }
  | { type: 'wallHit'; x: number; y: number }
  /** A barrel or box gives way, and sometimes there was something in it. */
  | { type: 'smashed'; actorId: number; prop: number; x: number; y: number; found: 'coins' | 'flask' | null }
  | { type: 'trap'; id: number; kind: 'spikes' | 'blade'; x: number; y: number }
  | { type: 'exitOpened'; x: number; y: number }
  | { type: 'victory' }
  | { type: 'defeat' };
