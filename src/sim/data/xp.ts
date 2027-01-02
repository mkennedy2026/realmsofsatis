/** What experience is worth, and what it takes. Every number to do with levels is in here. */
import type { EnemyTypeId } from '../types';
import type { DifficultyId } from './difficulty';

/** For each foe put down. Those called up in the middle of a fight give nothing. */
export const FOE_XP: Record<EnemyTypeId, number> = { skeleton: 4, bandit: 5, crossbow: 5, armored: 8, sailor: 5, mimic: 15, thief: 15, warlord: 60, bonecaller: 60, twin: 30, dutchman: 120, deepminer: 5, magmahound: 5, crystalcrawler: 6, furnaceguard: 9, sentinelstone: 9, minerboss: 70, kingdong: 140 };
/** An elite is worth this many of its kind. */
export const ELITE_XP = 3;
/** For a room walked into for the first time, and for a puzzle solved. */
export const ROOM_XP = 5;
export const PUZZLE_XP = 25;
/** For seeing a level through to the end. */
export const WIN_XP = 100;
/** What all of it is multiplied by. */
export const XP_RATE: Record<DifficultyId, number> = { page: 0.8, squire: 0.8, knight: 1, lord: 1.3 };

export const LEVEL_CAP = 20;
/** What it takes to get from this level to the next. */
export const levelCost = (level: number): number => 150 + 40 * level;

export interface Standing {
  level: number;
  /** How far into this level, and how far it is to the next: 0 at the highest. */
  into: number;
  next: number;
}

/** The level that so much experience comes to. Only the total is ever saved. */
export function standing(xp: number): Standing {
  let level = 1;
  let into = Math.max(0, Math.floor(xp));
  while (level < LEVEL_CAP && into >= levelCost(level)) into -= levelCost(level++);
  return level < LEVEL_CAP ? { level, into, next: levelCost(level) } : { level, into: 0, next: 0 };
}
