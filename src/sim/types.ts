/**
 * Everything that describes a running game. All of it is plain JSON: a server can
 * send it to clients, and a client can save and restore it.
 */

export type PlayerId = string;
export type ClassId = 'knight';
export type EnemyTypeId = 'skeleton' | 'bandit' | 'armored';

/** What one player wants to do during one tick. This is all a client ever sends. */
export interface PlayerInput {
  /** Movement on the ground plane, each -1..1. +y is south (down the screen). */
  moveX: number;
  moveY: number;
  /** Direction the player is aiming, radians. 0 = east, PI/2 = south. */
  aim: number;
  /** Held. */
  attack: boolean;
  /** Held. */
  block: boolean;
}

export const NO_INPUT: PlayerInput = { moveX: 0, moveY: 0, aim: 0, attack: false, block: false };

export type Action = 'idle' | 'move' | 'attack' | 'block' | 'stagger' | 'dead';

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
  stamina: number;
  maxStamina: number;
  /** Seconds before stamina starts to come back. */
  staminaDelay: number;
  /** Counts swings, to alternate between the two sword cuts. */
  combo: number;
  /** Attack held during the previous tick, or queued. */
  attackQueued: boolean;
}

export type AiMode = 'idle' | 'chase' | 'circle' | 'retreat' | 'return';

export interface EnemyState extends Actor {
  kind: 'enemy';
  type: EnemyTypeId;
  roomId: number;
  homeX: number;
  homeY: number;
  mode: AiMode;
  targetId: number | null;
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
}

export type Entity = PlayerState | EnemyState;

export interface RoomState {
  id: number;
  entered: boolean;
  cleared: boolean;
}

export type Phase = 'playing' | 'victory' | 'defeat';

export interface WorldState {
  tick: number;
  rng: number;
  nextId: number;
  phase: Phase;
  players: PlayerState[];
  enemies: EnemyState[];
  rooms: RoomState[];
}

/** Things that happened during a tick, for sound, blood and screen shake. */
export type SimEvent =
  | { type: 'swing'; actorId: number; weapon: 'sword' | 'axe' | 'greatsword' }
  | { type: 'hit'; targetId: number; sourceId: number; damage: number; x: number; y: number; dir: number; armored: boolean }
  | { type: 'block'; targetId: number; sourceId: number; x: number; y: number; broken: boolean }
  | { type: 'death'; actorId: number; x: number; y: number; dir: number }
  | { type: 'alert'; actorId: number }
  | { type: 'roomEntered'; roomId: number }
  | { type: 'roomCleared'; roomId: number }
  | { type: 'victory' }
  | { type: 'defeat' };
