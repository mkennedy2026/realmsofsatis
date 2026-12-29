/** What sets one room, or one foe, apart from the rest of its kind, and what a cursed chest costs. */

/** Shared by placement checks and live collision bodies. */
export const ELITE_SIZE = 1.14;

export type ModId = 'gilded' | 'frenzied' | 'dark' | 'hallowed' | 'volatile';

export interface ModDef {
  name: string;
  /** Said as you walk in. */
  note: string;
}

export const MODS: Record<ModId, ModDef> = {
  gilded: { name: 'Gilded', note: 'Foes here are tougher, and carry three times the coin.' },
  frenzied: { name: 'Frenzied', note: 'Foes here are a fifth faster, and leave better things behind.' },
  dark: { name: 'Unlit', note: 'The lamps are out. They see no better than you do.' },
  hallowed: { name: 'Hallowed', note: 'You strike a quarter harder in here.' },
  volatile: { name: 'Volatile', note: 'The dead burst a moment after they fall. Stand clear.' },
};
export const MOD_IDS = Object.keys(MODS) as ModId[];

/** What is added to the health and the blows of ordinary foes by the far end of a dungeon, where whoever meets them has grown too. The first half is as it is: one more blow for each is a great deal to ask of someone who has nothing yet. */
export const DEEPER = { health: 0.9, might: 0.25 };

export type EliteId = 'swift' | 'stout' | 'hungry' | 'warding';

export interface EliteDef {
  name: string;
  note: string;
  health: number;
  might: number;
}

/** A foe worth crossing the room for, or going round. Whoever kills one is offered a power. */
export const ELITES: Record<EliteId, EliteDef> = {
  swift: { name: 'Swift', note: 'Everything it does, it does a quarter faster.', health: 1.9, might: 1.1 },
  stout: { name: 'Stout', note: 'It takes a great deal of killing, and will not be staggered easily.', health: 3, might: 1.15 },
  hungry: { name: 'Hungry', note: 'It heals by hurting you.', health: 2, might: 1.15 },
  warding: { name: 'Warding', note: 'The others take half damage while it stands. Kill it first.', health: 1.9, might: 1 },
};
export const ELITE_IDS = Object.keys(ELITES) as EliteId[];

export type CurseId = 'frail' | 'weary' | 'thirst' | 'leaden';

export interface CurseDef {
  name: string;
  note: string;
}

export const CURSES: Record<CurseId, CurseDef> = {
  frail: { name: 'Frailty', note: 'you take 40% more damage' },
  weary: { name: 'Weariness', note: 'your stamina comes back at half speed' },
  thirst: { name: 'Thirst', note: 'flasks and prayers heal half as much' },
  leaden: { name: 'Leaden Feet', note: 'you walk a sixth slower' },
};
export const CURSE_IDS = Object.keys(CURSES) as CurseId[];
/** How many rooms have to be cleared before a curse lifts. */
export const CURSED_FOR = 2;
