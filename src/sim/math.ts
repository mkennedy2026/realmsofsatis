/** Small vector and angle helpers. Ground plane: +x is east, +y is south, angles grow clockwise. */

export const TAU = Math.PI * 2;

export interface Vec {
  x: number;
  y: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/** Signed smallest difference a - b, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

export function turnTowards(from: number, to: number, maxStep: number): number {
  const d = angleDiff(to, from);
  return Math.abs(d) <= maxStep ? to : from + Math.sign(d) * maxStep;
}

/**
 * Seeded random numbers (mulberry32). The seed lives in the world state so that
 * a server and its clients, or a replay, get the same sequence.
 */
export function nextRandom(holder: { rng: number }): number {
  let t = (holder.rng = (holder.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
