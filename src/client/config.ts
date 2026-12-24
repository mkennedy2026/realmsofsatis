/** Numbers shared by everything that draws. The simulation works in metres. */
export const TILE = 56;
/** Art is rendered this much denser than the world grid (see tools/art). */
export const ART_SCALE = 1.34;
export const ART_PPM = TILE * ART_SCALE;
export const SPRITE_SCALE = 1 / ART_SCALE;
/** How tall walls are drawn, and the low lip left where a wall would hide the floor. */
export const WALL_H = 72;
export const WALL_LOW = 14;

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
