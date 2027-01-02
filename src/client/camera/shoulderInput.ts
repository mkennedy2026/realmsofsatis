import { MUZZLE, NEAREST_SIGHT, rayIntoFoe, ROOF } from '../../sim/aim';
import { untouchable } from '../../sim/combat';
import type { EnemyState, Sight } from '../../sim/types';
import { DEFAULT_CAMERA_PITCH, lookDirection } from './shoulder';

export const BOLT_HEIGHT = 1.12; // The existing campaign's rendered missile height, not camera pitch.
const CONVERGENCE = 7;
export const START_LOOK = { yaw: 0, pitch: DEFAULT_CAMERA_PITCH };

export function shouldUseShoulder(mode: { level: number; online: boolean; touch: boolean; gamepad: boolean; captureUnavailable: boolean }): boolean {
  return (mode.level === 1 || mode.level === 2) && !mode.touch && !mode.gamepad && !mode.captureUnavailable;
}

export function turnShoulderLook(view: { yaw: number; pitch: number }, dx: number, dy: number, sensitivity = 1) {
  const rate = 0.0026 * sensitivity;
  const yaw = view.yaw + dx * rate;
  return { yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), pitch: Math.max(-1.15, Math.min(1.16, view.pitch - dy * rate)) };
}

export function rotateShoulderMove(moveX: number, moveY: number, yaw: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return { moveX: moveX * c - moveY * s, moveY: moveX * s + moveY * c };
}

/** A marker on the campaign's flat projectile plane. Parallax converges at seven metres. */
export function planarReticle(actor: { x: number; y: number }, yaw: number, eye: { x: number; z: number }) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const shoulder = (eye.x - actor.x) * c + (eye.z - actor.y) * s;
  const dx = CONVERGENCE * s + shoulder * c, dy = -CONVERGENCE * c + shoulder * s;
  return { x: actor.x + dx, y: actor.y + dy, aim: Math.atan2(dy, dx) };
}

/** Draw along the same horizontal direction submitted to the simulation, not a second aim calculation. */
export function shotReticle(actor: { x: number; y: number }, aim: number | null) {
  return aim === null ? null : { x: actor.x + CONVERGENCE * Math.cos(aim), y: actor.y + CONVERGENCE * Math.sin(aim) };
}

/** Find what the centre ray actually crosses, without steering toward nearby foes. */
export function crosshairSight(
  eye: { x: number; y: number; z: number }, yaw: number, pitch: number, actor: { x: number; y: number },
  foes: Iterable<{ foe: EnemyState; x: number; y: number }>, clear: (ax: number, ay: number, bx: number, by: number) => boolean, reach: number,
): Sight {
  const dir = lookDirection(yaw, pitch);
  const o = { x: eye.x, y: eye.z, h: eye.y }, d = { x: dir.x, y: dir.z, h: dir.y };
  const horizontal = Math.hypot(d.x, d.y);
  const along = ((actor.x - o.x) * d.x + (actor.y - o.y) * d.y) / horizontal;
  const point = (k: number) => ({ x: o.x + d.x * k, y: o.y + d.y * k, h: o.h + d.h * k });
  let far = Math.max(0, (along + MUZZLE.ahead + reach) / horizontal);
  if (d.h < 0 && o.h >= 0) far = Math.min(far, -o.h / d.h);
  else if (d.h > 0 && o.h <= ROOF) far = Math.min(far, (ROOF - o.h) / d.h);
  const end = point(far);
  if (!clear(o.x, o.y, end.x, end.y)) {
    let open = 0;
    for (let i = 0; i < 14; i++) {
      const k = (open + far) / 2;
      const at = point(k);
      if (clear(o.x, o.y, at.x, at.y)) open = k;
      else far = k;
    }
    far = open;
  }
  for (const at of foes) {
    if (at.foe.action === 'dead' || untouchable(at.foe)) continue;
    const hit = rayIntoFoe(at.foe, at, o, d, 0.001, far, false);
    if (hit) far = hit.k;
  }
  return point(far);
}

/** Converge on the sight only when it's ahead of the bow, never reverse facing at close floor/wall hits. */
export function bowReticle(actor: { x: number; y: number }, yaw: number, sight: Sight) {
  const fx = Math.sin(yaw), fy = -Math.cos(yaw);
  const dx = sight.x - actor.x, dy = sight.y - actor.y;
  const ahead = dx * fx + dy * fy;
  const limit = MUZZLE.ahead + NEAREST_SIGHT + 0.01;
  if (ahead >= limit && Math.abs(dx * fy - dy * fx) <= ahead * 0.6) {
    return { aim: Math.atan2(dy, dx), sight };
  }
  return { aim: yaw - Math.PI / 2, sight: { x: actor.x + fx * limit, y: actor.y + fy * limit, h: sight.h } };
}
