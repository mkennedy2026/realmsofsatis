/**
 * How large each foe is seen to be, measured from its model: half its width and how tall it stands, in metres.
 * `radius` in enemies.ts is the room it takes up on the floor, and a good deal narrower than the picture.
 */
import type { EnemyTypeId } from '../types';

export const SHOWN: Record<EnemyTypeId, readonly [half: number, tall: number]> = {
  skeleton: [0.31, 1.57], bandit: [0.35, 1.65], crossbow: [0.32, 1.66], armored: [0.42, 1.87], mimic: [0.57, 1.08],
  sailor: [0.33, 1.49], thief: [0.32, 1.6], twin: [0.44, 2.12], bonecaller: [0.42, 2.5], dutchman: [0.62, 2.19],
  warlord: [0.52, 2.48], deepminer: [0.46, 1.54], magmahound: [0.69, 0.97], crystalcrawler: [0.56, 0.86],
  furnaceguard: [0.58, 2.05], sentinelstone: [0.73, 2.08], minerboss: [0.61, 2], kingdong: [0.74, 2.64],
};

/** Room round a staff bolt: it is a ball of light, not a needle. */
export const BOLT_GIRTH = 0.25;
/**
 * A bolt flies this high and the camera looks down at 47.5 degrees, so it is seen over floor that lies this many
 * metres for each metre of difference in height further north than the floor it is really over.
 */
export const BOLT_HIGH = 1.12;
export const SLANT = 1 / Math.tan((47.5 * Math.PI) / 180);
