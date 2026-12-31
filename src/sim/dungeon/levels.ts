/** The five levels of the game, from the top down. */
import { buildDutchesDungeon } from './dutches';
import { buildDongsDepths } from './dongs';
import type { Dungeon } from './types';

export interface LevelDef {
  number: number;
  name: string;
  /** Null until it has been built. */
  /** party: how many are going in, which decides how large the fighting rooms are. */
  build: ((seed: number, party?: number) => Dungeon) | null;
}

export function playableRealm(raw: string | null | undefined): number {
  return LEVELS.find((entry) => entry.build && String(entry.number) === raw)?.number ?? 1;
}

export const LEVELS: LevelDef[] = [
  { number: 1, name: 'Dutches Dungeon', build: buildDutchesDungeon },
  { number: 2, name: 'Dongs Depths', build: buildDongsDepths },
  { number: 3, name: 'Level 3', build: null },
  { number: 4, name: 'Level 4', build: null },
  { number: 5, name: 'Level 5', build: null },
];

/** Where a party that has won a level may go on to, if anywhere. */
export const deeperThan = (level: number): number | undefined => (LEVELS[level]?.build ? level + 1 : undefined);
