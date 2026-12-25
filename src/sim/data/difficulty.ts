export type DifficultyId = 'squire' | 'knight' | 'lord';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  note: string;
  /** Multipliers on what enemies deal and can take. */
  might: number;
  health: number;
  /** How many swordsmen may set on one player at once. */
  attackers: number;
  /** Multiplier on their pause between blows. */
  pause: number;
  /** Multiplier on the time in which raising the shield parries. */
  parry: number;
  /** Flasks more or fewer than the class usually carries. */
  flasks: number;
  /** Added to the luck of what foes leave behind. */
  luck: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  squire: { id: 'squire', name: 'Squire', note: 'For learning. Marks on the ground show where a blow will land. Foes hit softer, one at a time, and you carry five flasks.', might: 0.6, health: 0.85, attackers: 1, pause: 1.35, parry: 1.35, flasks: 2, luck: 0 },
  knight: { id: 'knight', name: 'Knight', note: 'The dungeon as it was meant to be. Nothing marks where a blow will land: watch their arms.', might: 0.8, health: 1, attackers: 2, pause: 1.25, parry: 1, flasks: 0, luck: 0 },
  lord: { id: 'lord', name: 'Lord', note: 'No marks. Foes hit harder, press together and give you little rest. Two flasks, and better spoils.', might: 1.1, health: 1.1, attackers: 3, pause: 1, parry: 0.85, flasks: -1, luck: 0.6 },
};
