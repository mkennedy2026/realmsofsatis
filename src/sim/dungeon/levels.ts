/** The five levels of the game, from the top down. */
import { buildDutchesDungeon } from './dutches';
import type { Dungeon } from './types';

export interface LevelDef {
  number: number;
  name: string;
  /** Null until it has been built. */
  build: ((seed: number) => Dungeon) | null;
}

export const LEVELS: LevelDef[] = [
  { number: 1, name: 'Dutches Dungeon', build: buildDutchesDungeon },
  { number: 2, name: 'Level 2', build: null },
  { number: 3, name: 'Level 3', build: null },
  { number: 4, name: 'Level 4', build: null },
  { number: 5, name: 'Level 5', build: null },
];
