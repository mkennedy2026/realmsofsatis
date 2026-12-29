/** What things are worth. Coins found in a dungeon can be spent there, and whatever is left goes home with you. */
import type { EnemyTypeId, Rarity } from '../types';

/** What each foe has on it. Only lair bosses pay the whole standing party. */
export const PURSE: Record<EnemyTypeId, number> = { skeleton: 3, bandit: 5, crossbow: 5, armored: 8, sailor: 4, mimic: 14, warlord: 45, bonecaller: 45, twin: 24, thief: 60, dutchman: 90, deepminer: 5, magmahound: 4, crystalcrawler: 7, furnaceguard: 9, sentinelstone: 9, minerboss: 50, kingdong: 100 };
export const ELITE_PURSE = 4;
/** In any chest, besides whatever else it holds. */
export const CHEST_COINS = 8;
export const CURSED_COINS = 30;

export const PRICES = {
  flask: 30,
  gift: 55,
  power: 110,
  item: { common: 25, uncommon: 45, rare: 80, legendary: 150 } satisfies Record<Rarity, number>,
};
/** Of your full health, what a blood altar asks for a power. It does not come back until the run ends. */
export const ALTAR_TOLL = 0.2;
/** For seeing a level through to the end. */
export const TRIUMPH = 100;
