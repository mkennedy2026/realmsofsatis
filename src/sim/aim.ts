/**
 * Precise manual aim for player missiles: where the bow lets go, how a shot is steered onto the point under the
 * crosshair, and where on a foe's drawn body an arrow lands. No target is ever chosen for the player here.
 */
import { ENEMIES } from './data/enemies';
import { BOLT_GIRTH, SHOWN } from './data/silhouettes';
import { angleDiff, clamp } from './math';
import type { EnemyState, EnemyTypeId, Entity, Sight } from './types';

/** The bow hand at the loose, measured from the archer's baked release pose: ahead of the body, to its right, and above the floor. */
export const MUZZLE = { ahead: 0.72, side: 0.08, high: 1.34 } as const;
/** A sight nearer than this to the bow, or this far off to the side of where the hero faces, cannot steer the shot. */
export const NEAREST_SIGHT = 0.5;
const WIDEST_SIGHT = 0.6;
/** The steepest a shot may climb or dip, metres up per metre along. */
export const STEEPEST = 2;
/** Above this a sighted arrow has met the roof of the shoulder-view realms. */
export const ROOF = 5.6;
/** Extra harm for an arrow to the head, and the smaller share for one of the great foes. */
export const HEADSHOT = 1.5;
export const BOSS_HEADSHOT = 1.25;
/** How thick an arrow counts as, for the head and the height of a body. */
const ARROW_GIRTH = 0.04;

/**
 * Where the head sits on each foe that has one, measured from its baked rig at rest: the height of the neck and
 * how far forward of its middle. Beasts, crawlers and the mimic have none to aim at.
 */
const HEADS: Partial<Record<EnemyTypeId, readonly [neck: number, ahead: number]>> = {
  skeleton: [1.4, 0.07], bandit: [1.37, 0.07], crossbow: [1.39, 0.05], armored: [1.62, 0.04], sailor: [1.33, 0.1],
  thief: [1.32, 0.11], twin: [1.7, 0.04], bonecaller: [1.76, 0.1], dutchman: [1.82, 0.04], warlord: [1.94, 0.07],
  deepminer: [1.29, 0.16], furnaceguard: [1.77, 0.09], sentinelstone: [1.71, 0.2], minerboss: [1.7, 0.24], kingdong: [2.23, 0.07],
};

export interface Point3 { x: number; y: number; h: number }

const finite = (...v: number[]) => v.every(Number.isFinite);

/** The sight as sent by a client, or nothing if it is not three sane numbers. */
export function cleanSight(raw: unknown): Sight | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { x, y, h } = raw as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof h !== 'number' || !finite(x, y, h)) return undefined;
  if (Math.abs(x) > 1e4 || Math.abs(y) > 1e4) return undefined;
  return { x, y, h: clamp(h, -50, 50) };
}

/** The bow hand, in the world, for a hero at x, y facing this way. */
export function muzzleOf(at: { x: number; y: number }, facing: number, centred = false): Point3 {
  const [c, s] = [Math.cos(facing), Math.sin(facing)];
  // +y is south, so the right of someone facing east is +y.
  // A flat shot has only a direction, so keep it on the legacy aim line through the hero.
  const side = centred ? 0 : MUZZLE.side;
  return { x: at.x + c * MUZZLE.ahead - s * side, y: at.y + s * MUZZLE.ahead + c * side, h: MUZZLE.high };
}

/**
 * The line from the bow to the sight: its heading on the floor and how steeply it climbs (metres up per metre along).
 * Null when the sight cannot sensibly steer the shot, and it goes straight ahead as before.
 */
export function sightLine(from: Point3, facing: number, sight: Sight | undefined): { dir: number; climb: number } | null {
  if (!sight) return null;
  const dx = sight.x - from.x, dy = sight.y - from.y;
  const along = Math.hypot(dx, dy);
  if (!finite(along) || along < NEAREST_SIGHT) return null;
  const dir = Math.atan2(dy, dx);
  if (Math.abs(angleDiff(dir, facing)) > WIDEST_SIGHT) return null;
  return { dir, climb: clamp((sight.h - from.h) / along, -STEEPEST, STEEPEST) };
}

const scaleOf = (t: EnemyState) => t.radius / ENEMIES[t.type].radius;

/** How tall a foe is drawn, elites and champions grown with it. */
export function drawnHeight(t: EnemyState): number {
  return SHOWN[t.type][1] * scaleOf(t);
}

/**
 * How near the middle of a body a missile must pass. An arrow or a staff bolt against a foe uses the drawn body,
 * never narrower than its footing; anything else, the footing.
 */
export function hitReach(t: Entity, staff: boolean, drawn: boolean): number {
  if (t.kind !== 'enemy' || !drawn) return t.radius + 0.08;
  return Math.max(t.radius + (staff ? BOLT_GIRTH : 0.08), SHOWN[t.type][0] * scaleOf(t) + (staff ? BOLT_GIRTH : 0.03));
}

/** The middle of a foe's head and how big it is, or null if it has none to aim at. */
export function headOf(t: EnemyState): { x: number; y: number; h: number; r: number } | null {
  const head = HEADS[t.type];
  if (!head) return null;
  const k = scaleOf(t);
  // From the neck to the top of the drawn figure, but never a pin's head nor a horned crown.
  const r = clamp((SHOWN[t.type][1] - head[0]) / 2, 0.11, 0.16) * k;
  return { x: t.x + Math.cos(t.facing) * head[1] * k, y: t.y + Math.sin(t.facing) * head[1] * k, h: head[0] * k + r, r };
}

/** The extra harm for an arrow passing this point of the air, or 1 if it is not in the head. */
export function headshotAt(t: EnemyState, x: number, y: number, h: number): number {
  const head = headOf(t);
  if (!head || !finite(x, y, h)) return 1;
  const reach = head.r + ARROW_GIRTH;
  if (Math.hypot(x - head.x, y - head.y, h - head.h) > reach + 1e-9) return 1;
  return ENEMIES[t.type].boss ? BOSS_HEADSHOT : HEADSHOT;
}

/**
 * Where a straight line in the air meets a standing body's drawn volume first, as the distance along it,
 * or null. The body is an upright cylinder from the floor to its drawn height.
 */
export function rayIntoBody(o: Point3, d: Point3, cx: number, cy: number, r: number, tall: number, near: number, far: number): number | null {
  const a = d.x * d.x + d.y * d.y;
  const fx = o.x - cx, fy = o.y - cy;
  const candidates: number[] = [];
  if (a > 1e-12) {
    const b = fx * d.x + fy * d.y;
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const root = Math.sqrt(disc);
      for (const t of [(-b - root) / a, (-b + root) / a]) {
        const h = o.h + d.h * t;
        if (h >= 0 && h <= tall) candidates.push(t);
      }
    }
  }
  // Down onto the top of it, or up into the soles.
  if (Math.abs(d.h) > 1e-9) {
    for (const level of [tall, 0]) {
      const t = (level - o.h) / d.h;
      const x = o.x + d.x * t - cx, y = o.y + d.y * t - cy;
      if (x * x + y * y <= r * r) candidates.push(t);
    }
  }
  // Starting inside it counts from the start.
  const nx = fx + d.x * near, ny = fy + d.y * near, nh = o.h + d.h * near;
  if (nx * nx + ny * ny <= r * r && nh >= 0 && nh <= tall) candidates.push(near);
  const hits = candidates.filter((t) => Number.isFinite(t) && t >= near && t <= far);
  return hits.length ? Math.min(...hits) : null;
}

/** First contact with the broad torso or the separate, much narrower head. */
export function rayIntoFoe(foe: EnemyState, at: { x: number; y: number }, o: Point3, d: Point3, near: number, far: number, projectile: boolean) {
  const head = headOf(foe);
  const pad = projectile ? ARROW_GIRTH : 0;
  const torso = head ? head.h - head.r : drawnHeight(foe);
  const radius = projectile ? hitReach(foe, false, true) : Math.max(foe.radius, SHOWN[foe.type][0] * scaleOf(foe));
  const body = rayIntoBody(o, d, at.x, at.y, radius, torso + pad, near, far);
  if (head) {
    const x = o.x - at.x - (head.x - foe.x), y = o.y - at.y - (head.y - foe.y), h = o.h - head.h;
    const a = d.x ** 2 + d.y ** 2 + d.h ** 2;
    const b = d.x * x + d.y * y + d.h * h;
    const r = head.r + pad;
    const c = x ** 2 + y ** 2 + h ** 2 - r ** 2;
    const disc = b ** 2 - a * c;
    if (a > 0 && disc >= 0) {
      const enter = Math.max(near, (-b - Math.sqrt(disc)) / a);
      const exit = (-b + Math.sqrt(disc)) / a;
      if (enter <= exit && enter <= far && (body === null || enter < body)) return { k: enter, head: true };
    }
  }
  return body === null ? null : { k: body, head: false };
}
