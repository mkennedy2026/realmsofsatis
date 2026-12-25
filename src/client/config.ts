/** Numbers shared by everything that draws. The simulation works in metres. */
import { BASE_IDS, type BaseId } from '../sim/data/arms';
import { BOONS, type BoonId, type Family } from '../sim/data/boons';
import type { EliteId } from '../sim/data/hazards';
import type { ClassId, Rarity } from '../sim/types';

export const TILE = 56;
/** Art is rendered this much denser than the world grid (see tools/art). */
export const ART_SCALE = 1.34;
export const ART_PPM = TILE * ART_SCALE;
export const SPRITE_SCALE = 1 / ART_SCALE;
/** How tall walls are drawn, and the low lip left where a wall would hide the floor. */
export const WALL_H = 72;
export const WALL_LOW = 14;

/** arms.webp has a picture for each of BASES, in order, and then one of the paladin's heater, which is painted another way. */
export const ARMS_COLUMNS = 7;
export const ARMS_ROWS = Math.ceil((BASE_IDS.length + 1) / ARMS_COLUMNS);
/** Which of them shows this to someone of this class. */
export const armsPicture = (base: BaseId, classId: ClassId): number => (base === 'heater' && classId === 'paladin' ? BASE_IDS.length : BASE_IDS.indexOf(base));
/** Muted, as everything here is, and always beside the word itself. The menu's own copy is in menu.css. */
export const RARITY_COLORS: Record<Rarity, number> = { common: 0xb9ad97, uncommon: 0x8aa873, rare: 0x7fa3c7, legendary: 0xd2964a };

/** The four families of powers, and what belongs to one class alone. The menu's own copy is in menu.css. */
export const FAMILY_COLORS: Record<Family | 'own', number> = { fire: 0xd9743a, cold: 0x8db9cc, blood: 0xc0392b, storm: 0xd9cc72, own: 0xd8ccb2 };
/** Which of them a boon is drawn in: one, or both of a pair. Gifts have none. */
export function familiesOf(id: BoonId): (Family | 'own')[] {
  const b = BOONS[id];
  return b.pair ? [...b.pair] : b.family ? [b.family] : b.only ? ['own'] : [];
}
/** Those who are worse than the rest of their kind stand in a glow of this colour. */
export const ELITE_COLORS: Record<EliteId, number> = { swift: 0xd9cc72, stout: 0xb58a5a, hungry: 0xc0392b, warding: 0x8db9cc };

export const DEPTH = {
  ground: 0,
  decal: 10,
  flat: 20,
  wallDecor: 30,
  // Actors and furniture sort by the y of their feet, which lies between these.
  light: 100000,
  overlay: 100100,
  health: 100200,
} as const;

/** Feet of the screen-height factor: things that stand up are foreshortened at 45 degrees. */
export const RISE = Math.SQRT1_2;
