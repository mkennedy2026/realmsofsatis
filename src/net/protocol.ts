/** What passes between the host program and the browsers playing on it. */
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
  brought?: Partial<Gear>;
  unlocked?: Unlocked;
}

export type ToHost =
  /** Before anything else: who you are. `key` is what an earlier sign-in gave, so a reload need not ask again. */
  | { t: 'signin'; name: string; password?: string; key?: string; create?: boolean }
  /** What the account has earned, to be kept by the host. */
  | { t: 'save'; profile: unknown }
  | ({ t: 'hello'; version: string; token: string; hostKey?: string } & Loadout)
  | ({ t: 'loadout' } & Loadout)
  | { t: 'input'; seq: number; input: PlayerInput }
  /** A guest steps into a run that is already under way. */
  | { t: 'enter' }
  /** The host's alone: begin a run, or call it off and go back to the title. */
  | { t: 'start'; difficulty: DifficultyId }
  | { t: 'stop' };

export interface Member {
  id: PlayerId;
  name: string;
  classId: ClassId;
  host: boolean;
}

export type Refusal = 'name' | 'password' | 'short' | 'taken' | 'unknown' | 'playing' | 'often';

export type ToPlayer =
  | { t: 'signed'; name: string; key: string; profile: unknown }
  | { t: 'unsigned'; why: Refusal }
  | { t: 'welcome'; id: PlayerId; host: boolean }
  | { t: 'refused'; why: 'full' | 'version' }
  /** A dungeon to stand in, and everything in it. */
  | { t: 'world'; seed: number; level: number; difficulty: DifficultyId; started: boolean; fresh: boolean; state: WorldState }
  /** The parts of the state that have changed, what happened, and the last input of each player that has been acted on. */
  | { t: 'state'; change: Partial<WorldState>; players: Patch; enemies: Patch; events: SimEvent[]; acks: Record<PlayerId, number> }
  | { t: 'party'; members: Member[]; started: boolean };
