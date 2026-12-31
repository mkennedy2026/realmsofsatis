import { DEFAULT_CAMERA_PITCH } from './shoulder';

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
