/** What passes between the host program and the browsers playing on it. */
import type { Character, Training, Wear } from '../meta/characters';
import type { Mark, WornId } from '../sim/data/worn';
import type { DifficultyId } from '../sim/data/difficulty';
import type { ClassId, Gear, PlayerId, PlayerInput, SimEvent, WorldState } from '../sim/types';
import type { Unlocked } from '../sim/world';

/** How many may be in one party, for now. */
export const PARTY = 5;
/** The host sends the world this often, in ticks. */
export const EVERY = 3;

/** What has changed in a list of actors: who is in it, if that changed, and the changed fields of each. */
export interface Patch {
  ids?: number[];
  each: ({ id: number } & Record<string, unknown>)[];
}

export interface Loadout {
  classId: ClassId;
  /** Which of their heroes. Without it, the class's own old record. */
  hero?: string;
  brought?: Partial<Gear>;
  /** Appearance comes from the host's record for the selected hero, not this message. */
  unlocked?: Omit<Unlocked, 'look'>;
}

export type ToHost =
  /** Before anything else: who you are. `key` is what an earlier sign-in gave, so a reload need not ask again. */
  | { t: 'signin'; name: string; password?: string; key?: string; create?: boolean }
  /** What the account has earned, to be kept by the host. */
  | { t: 'save'; profile: unknown }
  | ({ t: 'hello'; version: string; token: string; hostKey?: string } & Loadout)
  | ({ t: 'loadout' } & Loadout)
  /** In the camp: something learned, or all of it forgotten. The host does it if it may be done, and answers with the record either way. */
  | { t: 'train'; classId: ClassId; hero?: string; order: Training }
  | { t: 'gear'; hero?: string; wear?: Wear; mark?: { id: WornId; rank: 2 | 3; pick: Mark } }
  /** A hero is to be taken out of their slot, and what they learned with them. */
  | { t: 'dismiss'; hero: string }
  /** What a save code says each class has learned, to stand in place of what the host has. Only ever sent when the player has said so. */
  | { t: 'restore'; characters: unknown }
  | { t: 'input'; seq: number; input: PlayerInput }
  /** A guest steps into a run that is already under way. */
  | { t: 'enter' }
  /** The host's alone: begin a run, or call it off and go back to the title. */
  | { t: 'start'; difficulty: DifficultyId }
  | { t: 'stop' }
  /** The host's alone, and only between runs: which level the party goes down to. */
  | { t: 'realm'; level: number }
  /** The host's alone, once a level is won: everyone goes down to the next, as they are. */
  | { t: 'descend' };

export interface Member {
  id: PlayerId;
  name: string;
  classId: ClassId;
  host: boolean;
  level: number;
}

export type Refusal = 'name' | 'password' | 'short' | 'taken' | 'unknown' | 'playing' | 'often';

export type ToPlayer =
  | { t: 'signed'; name: string; key: string; profile: unknown }
  | { t: 'unsigned'; why: Refusal }
  /** What each of your classes has learned, as the host has it; how much experience the run had given when you came into it, and how much of it is already in the record. */
  | { t: 'record'; characters: Character[]; from: number; at: number }
  | { t: 'welcome'; id: PlayerId; host: boolean }
  | { t: 'refused'; why: 'full' | 'version' }
  /** A dungeon to stand in, and everything in it. */
  | { t: 'world'; seed: number; level: number; party: number; difficulty: DifficultyId; started: boolean; fresh: boolean; deeper?: boolean; state: WorldState }
  /** The parts of the state that have changed, what happened, and the last input of each player that has been acted on. */
  | { t: 'state'; change: Partial<WorldState>; players: Patch; enemies: Patch; events: SimEvent[]; acks: Record<PlayerId, number> }
  | { t: 'party'; members: Member[]; started: boolean };
