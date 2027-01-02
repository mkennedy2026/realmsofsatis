export type DifficultyId = 'page' | 'squire' | 'knight' | 'lord';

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
  page: { id: 'page', name: 'Page', note: 'Easy. Foes hit much softer, take longer between attacks, and come one at a time. Carry five flasks.', might: 0.42, health: 0.75, attackers: 1, pause: 1.55, parry: 1.55, flasks: 2, luck: 0 },
  squire: { id: 'squire', name: 'Squire', note: 'Medium. Foes attack one at a time, with longer openings and four flasks.', might: 0.7, health: 0.92, attackers: 1, pause: 1.35, parry: 1.3, flasks: 1, luck: 0 },
  knight: { id: 'knight', name: 'Knight', note: 'Hard. Foes are tougher and can press in pairs. Watch their windups.', might: 0.8, health: 1, attackers: 2, pause: 1.25, parry: 1, flasks: 0, luck: 0 },
  lord: { id: 'lord', name: 'Lord', note: 'Very hard. Foes hit harder and recover sooner, but no more than two press at once. Better spoils.', might: 0.95, health: 1.04, attackers: 2, pause: 1.15, parry: 0.95, flasks: 0, luck: 0.6 },
};
