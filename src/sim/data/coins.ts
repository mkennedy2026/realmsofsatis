/** What things are worth. Coins found in a dungeon can be spent there, and whatever is left goes home with you. */
import type { EnemyTypeId } from '../types';

/** What each foe has on it. Only lair bosses pay the whole standing party. */
export const PURSE: Record<EnemyTypeId, number> = { skeleton: 3, bandit: 5, crossbow: 5, armored: 8, sailor: 4, mimic: 14, warlord: 45, bonecaller: 45, twin: 24, thief: 60, dutchman: 90, deepminer: 5, magmahound: 4, crystalcrawler: 7, furnaceguard: 9, sentinelstone: 9, minerboss: 50, kingdong: 100 };
export const ELITE_PURSE = 4;
/** The chance that a foe leaves something more than its purse: a flask, or as much again twice over, up to SPOILS_COINS. An elite always does. */
export const SPOILS: Record<EnemyTypeId, number> = { skeleton: 0.24, bandit: 0.32, crossbow: 0.36, armored: 0.75, sailor: 0.32, mimic: 1, warlord: 1, bonecaller: 1, twin: 1, thief: 1, dutchman: 1, deepminer: 0.32, magmahound: 0.24, crystalcrawler: 0.36, furnaceguard: 0.7, sentinelstone: 0.7, minerboss: 1, kingdong: 1 };
/** Of what they leave, the share that is a flask. */
export const SPOILS_FLASK = 0.6;
export const SPOILS_COINS = 24;
/** What the master of the last hall adds to his purse for a level of which nothing was missed. */
export const EXPLORED = 60;
/** In any chest, besides whatever else it holds. */
export const CHEST_COINS = 8;
export const CURSED_COINS = 30;
/** Of the chests that might hold a power, the share that do; and the coins that come with a flask in the rest, and in the vault that stands beside the relic. */
export const ARMS_POWER = 0.35;
export const ARMS_COINS = 12;
export const VAULT_COINS = 60;

export const PRICES = {
  flask: 30,
  gift: 55,
  power: 110,
};
/** Of your full health, what a blood altar asks for a power. It does not come back until the run ends. */
export const ALTAR_TOLL = 0.2;
/** For seeing a level through to the end. */
export const TRIUMPH = 100;
