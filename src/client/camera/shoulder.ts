import { type Box3, Vector3 } from 'three';

export const DEFAULT_CAMERA_PITCH = -0.12;
export const CAMERA_SHOULDER_OFFSET = 0.48;
// Conservative near-plane envelope; keep the render near-plane corners within it.
export const CAMERA_CLEARANCE = 0.26;
const CAMERA_SKIN = 0.001;
const CAMERA_EXTENSION_RATE = 12;
const AXES = ['x', 'y', 'z'] as const;

export function lookDirection(yaw: number, pitch: number): Vector3 {
  const horizontal = Math.cos(pitch);
  return new Vector3(Math.sin(yaw) * horizontal, Math.sin(pitch), -Math.cos(yaw) * horizontal);
}

export const NEAR_FOLLOW = 2.8;
export const FAR_FOLLOW = 8;
export function followDistance(slider: number): number {
  return NEAR_FOLLOW + (FAR_FOLLOW - NEAR_FOLLOW) * Math.min(1, Math.max(0, slider));
}

// Slab intersection in units of delta, including hits that start inside a box.
function boxInterval(origin: Vector3, delta: Vector3, box: Box3, pad: number, limit: number) {
  if (box.isEmpty()) return null;
  let enter = 0;
  let exit = limit;
  for (const axis of AXES) {
    const start = origin[axis];
    const step = delta[axis];
    const min = box.min[axis] - pad;
    const max = box.max[axis] + pad;
    if (step === 0) {
      if (start < min || start > max) return null;
      continue;
    }
    const a = (min - start) / step;
    const b = (max - start) / step;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return { enter, exit };
}

function clearAnchor(pivot: Vector3, solids: readonly Box3[]): Vector3 {
  const pad = CAMERA_CLEARANCE;
  const anchor = pivot.clone();
  if (!solids.some((box) => !box.isEmpty() && AXES.every((axis) =>
    pivot[axis] >= box.min[axis] - pad && pivot[axis] <= box.max[axis] + pad))) return anchor;

  // A pivot next to (or inside) a solid has no clear sweep start. Escape the
  // union of padded boxes along the shortest of the six axial routes first.
  const ray = new Vector3();
  let nearest = Infinity;
  for (const axis of AXES) {
    for (const sign of [-1, 1]) {
      ray[axis] = sign;
      const intervals = solids.flatMap((solid) => {
        const interval = boxInterval(pivot, ray, solid, pad, nearest);
        return interval ? [interval] : [];
      }).sort((a, b) => a.enter - b.enter);
      let free = CAMERA_SKIN;
      for (const interval of intervals) {
        if (interval.enter > free) break;
        free = Math.max(free, interval.exit + CAMERA_SKIN);
      }
      if (free < nearest) {
        nearest = free;
        anchor.copy(pivot).addScaledVector(ray, free);
      }
    }
    ray[axis] = 0;
  }
  return anchor;
}

function clearLength(origin: Vector3, direction: Vector3, solids: readonly Box3[], length: number): number {
  for (const solid of solids) {
    const hit = boxInterval(origin, direction, solid, CAMERA_CLEARANCE, length);
    if (hit) length = Math.max(0, hit.enter - CAMERA_SKIN);
  }
  return length;
}

/** Returns the current boom length in meters; feed it back with dt in seconds. */
export function followCamera(
  pivot: Vector3, yaw: number, pitch: number, distance: number, solids: readonly Box3[],
  previousDistance?: number, dt = 1 / 60,
): { position: Vector3; direction: Vector3; distance: number } {
  const direction = lookDirection(yaw, pitch);
  const position = clearAnchor(pivot, solids);
  const desired = Math.max(0, distance);
  if (desired === 0) return { position, direction, distance: 0 };

  const right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  // Compress the shoulder first so hugging a side wall need not shorten
  // the backward boom. The diagonal sweep still catches walls and corners.
  const shoulder = clearLength(position, right, solids, Math.min(desired, CAMERA_SHOULDER_OFFSET));
  const back = Math.sqrt(desired * desired - shoulder * shoulder);
  const boom = right.multiplyScalar(shoulder).addScaledVector(direction, -back).normalize();
  const allowed = clearLength(position, boom, solids, desired);
  // Obstructions win instantly. Only the return to a longer boom is damped.
  const previous = previousDistance === undefined ? allowed : Math.max(0, previousDistance);
  const length = previous >= allowed ? allowed
    : previous + (allowed - previous) * -Math.expm1(-CAMERA_EXTENSION_RATE * Math.max(0, dt));
  return { position: position.addScaledVector(boom, length), direction, distance: length };
}
