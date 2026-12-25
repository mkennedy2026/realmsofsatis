/** Things every body in the world can do: change action, be shoved, walk. */
import type { CollisionMap } from './collision';
import type { Action, Actor } from './types';

export function setAction(a: Actor, action: Action): void {
  if (a.action === action) return;
  a.action = action;
  a.actionTime = 0;
}

export function stagger(a: Actor, seconds: number): void {
  a.action = 'stagger';
  a.actionTime = 0;
  a.staggerFor = seconds;
  a.moving = false;
}

export function knock(a: Actor, dir: number, speed: number): void {
  a.kx += Math.cos(dir) * speed;
  a.ky += Math.sin(dir) * speed;
}

/** How much of your pace is left when wading. */
const WADING = 0.78;

/** Walks a body at a velocity for one tick and records how far it really got. */
export function walk(a: Actor, map: CollisionMap, vx: number, vy: number, dt: number, seaborn = false): void {
  if (!seaborn && map.inWater(a.x, a.y)) {
    vx *= WADING;
    vy *= WADING;
  }
  const wanted = Math.hypot(vx, vy) * dt;
  if (wanted < 1e-5) {
    a.moving = false;
    return;
  }
  const { x, y } = a;
  map.move(a, vx * dt, vy * dt);
  const got = Math.hypot(a.x - x, a.y - y);
  a.walked += got;
  // Pushing straight into a wall should not play the walk cycle.
  a.moving = got > wanted * 0.25;
}

export function slideFromKnockback(a: Actor, map: CollisionMap, dt: number): void {
  if (Math.abs(a.kx) < 0.05 && Math.abs(a.ky) < 0.05) {
    a.kx = a.ky = 0;
    return;
  }
  map.move(a, a.kx * dt, a.ky * dt);
  const decay = Math.exp(-11 * dt);
  a.kx *= decay;
  a.ky *= decay;
}
