/**
 * The game's figures: rigid parts on bones, two-bone limbs, and cloth that follows the legs. The same rules as tools/art/kit.py.
 * In a figure's own space x is forwards, y to its left and z up, in metres; angles are degrees. Nothing here makes anything new:
 * it runs for everyone on the screen, sixty times a second.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';

export type Raw = Record<string, number | number[]>;
export interface RigShape {
  hip_h: number;
  hip_w: number;
  thigh: number;
  shin: number;
  ankle: number;
  spine: number;
  shoulder: number[];
  neck: number[];
  upper: number;
  fore: number;
  /** Where a furnace door hangs on the breast. */
  door?: number[];
}

/** Everything a pose says, and how many numbers each takes. */
const KEYS = {
  root: 3, root_yaw: 1, root_pitch: 1, root_roll: 1,
  drop: 1, sway: 1, shift: 1,
  pelvis_yaw: 1, pelvis_pitch: 1, pelvis_roll: 1,
  chest_yaw: 1, chest_pitch: 1, chest_roll: 1,
  head_yaw: 1, head_pitch: 1, head_roll: 1,
  footL: 3, footR: 3, toeL: 1, toeR: 1, splayL: 1, splayR: 1,
  handL: 3, handR: 3, elbowL: 3, elbowR: 3,
  weapon_yaw: 1, weapon_pitch: 1, weapon_roll: 1,
  off_yaw: 1, off_pitch: 1, off_roll: 1,
  two_handed: 1, grip2: 1,
  // cloth, the flask in the hand, and how far a bow is drawn and whether there is an arrow on it
  wind: 1, flap: 1, flask: 1, draw: 1, nock: 1,
} as const;
export type Key = keyof typeof KEYS;
export const AT = {} as Record<Key, number>;
let total = 0;
for (const k of Object.keys(KEYS) as Key[]) {
  AT[k] = total;
  total += KEYS[k];
}
export const POSE_SIZE = total;
export type Pose = Float32Array;

export function toPose(raw: Raw, base: Raw): Pose {
  const out = new Float32Array(total);
  for (const k of Object.keys(KEYS) as Key[]) {
    const v = raw[k] ?? base[k] ?? 0;
    if (typeof v === 'number') out[AT[k]] = v;
    else for (let i = 0; i < v.length; i++) out[AT[k] + i] = v[i];
  }
  return out;
}
export function mix(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (let i = 0; i < total; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

const D = Math.PI / 180;

/** out = turned by yaw about z, then pitch about y, then roll about x. */
function turned(out: Matrix4, yaw: number, pitch: number, roll: number): Matrix4 {
  const cy = Math.cos(yaw * D), sy = Math.sin(yaw * D), cp = Math.cos(pitch * D), sp = Math.sin(pitch * D), cr = Math.cos(roll * D), sr = Math.sin(roll * D);
  return out.set(cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr, 0, sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr, 0, -sp, cp * sr, cp * cr, 0, 0, 0, 0, 1);
}
/** Which way something points that is turned so. */
const aim = (out: Vector3, yaw: number, pitch: number) => out.set(Math.cos(yaw * D) * Math.cos(pitch * D), Math.sin(yaw * D) * Math.cos(pitch * D), Math.sin(pitch * D));

const bx = new Vector3();
const by = new Vector3();
const bz = new Vector3();
/** Stands a bone at `from`, its z along `z` and its x as near as may be to `hint`. */
export function basis(out: Matrix4, from: Vector3, z: Vector3, hint: Vector3): Matrix4 {
  bz.copy(z).normalize();
  bx.copy(hint).addScaledVector(bz, -hint.dot(bz));
  if (bx.lengthSq() < 1e-10) bx.set(1, 0, 0).addScaledVector(bz, -bz.x);
  bx.normalize();
  by.crossVectors(bz, bx);
  return out.makeBasis(bx, by, bz).setPosition(from);
}

const n = new Vector3();
const p = new Vector3();
/** Where a limb of two lengths bends, and where it ends, reaching from a to target. */
function bend(joint: Vector3, end: Vector3, a: Vector3, target: Vector3, l1: number, l2: number, pole: Vector3): void {
  n.subVectors(target, a);
  const far = n.length();
  const dist = Math.max(Math.min(far, (l1 + l2) * 0.999), Math.abs(l1 - l2) * 1.01);
  if (far > 1e-6) n.divideScalar(far);
  else n.set(0, 0, -1);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  p.copy(pole).addScaledVector(n, -pole.dot(n));
  if (p.lengthSq() > 1e-12) p.normalize();
  else p.set(1, 0, 0);
  joint.copy(a).addScaledVector(n, x).addScaledVector(p, h);
  end.copy(a).addScaledVector(n, dist);
}

const turn = new Matrix4();
const flex = new Matrix4();
const root = new Matrix4();
const pelvis = new Matrix4();
const chest = new Matrix4();
const weapon = new Matrix4();
const hip = new Vector3();
const target = new Vector3();
const joint = new Vector3();
const end = new Vector3();
const pole = new Vector3();
const way = new Vector3();
const hint = new Vector3();
const toe = new Vector3();
const right = new Vector3();
const left = new Vector3();
const shoulder = new Vector3();
const out = new Vector3();
const back = new Vector3();
const spin = new Quaternion();
const GONE = 1e-4;

const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();
const q2 = new Quaternion();
const ONE = new Vector3(1, 1, 1);

const SIDES = [
  { sign: 1, foot: 'footL', toe: 'toeL', splay: 'splayL', thigh: 'thighL', shin: 'shinL', knee: 'kneeL' },
  { sign: -1, foot: 'footR', toe: 'toeR', splay: 'splayR', thigh: 'thighR', shin: 'shinR', knee: 'kneeR' },
] as const;
const ARMS = [
  { sign: -1, elbow: 'elbowR', upper: 'upperR', fore: 'foreR', hand: 'handR' },
  { sign: 1, elbow: 'elbowL', upper: 'upperL', fore: 'foreL', hand: 'handL' },
] as const;

/** The hands of the foundry's people are carved closed: they are laid to what they hold, whichever way the forearm comes to it. */
const haft = new Vector3();
const palm = new Vector3();

export class Rig {
  /** Degrees a furnace door stands open, and how far a drill has turned. */
  door = 0;
  drill = 0;
  /** Where every bone is, in the figure's own space. */
  readonly M: Matrix4[];
  private readonly at: Record<string, number> = {};

  constructor(
    readonly names: readonly string[],
    readonly shape: RigShape,
  ) {
    this.M = names.map((name, i) => {
      this.at[name] = i;
      return new Matrix4();
    });
  }
  bone(name: string): Matrix4 {
    return this.M[this.at[name]];
  }
  has(name: string): boolean {
    return name in this.at;
  }

  pose(q: Pose): void {
    const s = this.shape;
    const R = AT.root;
    turned(root, q[AT.root_yaw], q[AT.root_pitch], q[AT.root_roll]).setPosition(q[R], q[R + 1], q[R + 2]);
    this.bone('root').copy(root);
    turn.makeTranslation(q[AT.shift], q[AT.sway], s.hip_h - q[AT.drop]);
    pelvis.multiplyMatrices(root, turn).multiply(turned(turn, q[AT.pelvis_yaw], q[AT.pelvis_pitch], q[AT.pelvis_roll]));
    this.bone('pelvis').copy(pelvis);
    chest.multiplyMatrices(pelvis, turned(turn, q[AT.chest_yaw], q[AT.chest_pitch], q[AT.chest_roll]).setPosition(0, 0, s.spine));
    this.bone('chest').copy(chest);
    this.bone('head').multiplyMatrices(chest, turned(turn, q[AT.head_yaw], q[AT.head_pitch], q[AT.head_roll]).setPosition(s.neck[0], s.neck[1], s.neck[2]));

    for (const side of SIDES) {
      const F = AT[side.foot];
      hip.set(0, side.sign * s.hip_w, -0.02).applyMatrix4(pelvis);
      target.set(q[F], q[F + 1], q[F + 2] + s.ankle).applyMatrix4(root);
      const splay = q[AT[side.splay]];
      const pitch = q[AT[side.toe]];
      flex.multiplyMatrices(root, turned(turn, splay, pitch, 0));
      toe.set(1, 0, 0).transformDirection(flex);
      pole.set(1, 0, 0.15).applyMatrix4(turned(turn, splay * 0.8, 0, 0)).transformDirection(root);
      bend(joint, end, hip, target, s.thigh, s.shin, pole);
      basis(this.bone(side.thigh), hip, way.subVectors(joint, hip), pole);
      basis(this.bone(side.shin), joint, way.subVectors(end, joint), pole);
      basis(this.bone(side.knee), joint, way.subVectors(hip, end), pole);
      // Flat on the ground it stands upright, whatever the leg above it does.
      if (Math.abs(pitch) < 1) way.set(0, 0, 1);
      else way.set(0, 0, 1).transformDirection(flex);
      basis(this.bone(side.foot), end, way, toe);
    }

    const wy = q[AT.weapon_yaw];
    aim(way, wy, q[AT.weapon_pitch]).transformDirection(root);
    aim(hint, wy + 90, 0).transformDirection(root).applyQuaternion(spin.setFromAxisAngle(way, q[AT.weapon_roll] * D));
    right.set(q[AT.handR], q[AT.handR + 1], q[AT.handR + 2]).applyMatrix4(chest);
    left.set(q[AT.handL], q[AT.handL + 1], q[AT.handL + 2]).applyMatrix4(chest);
    basis(weapon, right, way, hint);
    const both = q[AT.two_handed];
    if (both > 0) left.lerp(back.copy(right).addScaledVector(way, -q[AT.grip2]), both);
    for (const arm of ARMS) {
      const E = AT[arm.elbow];
      shoulder.set(s.shoulder[0], arm.sign * s.shoulder[1], s.shoulder[2]).applyMatrix4(chest);
      pole.set(q[E], q[E + 1], q[E + 2]).transformDirection(chest);
      bend(joint, end, shoulder, arm.sign < 0 ? right : left, s.upper, s.fore, pole);
      out.set(0, arm.sign, 0.2).transformDirection(chest);
      basis(this.bone(arm.upper), shoulder, way.subVectors(joint, shoulder), out);
      basis(this.bone(arm.fore), joint, way.subVectors(end, joint), out);
      basis(this.bone(arm.sign < 0 ? 'elbowR' : 'elbowL'), joint, v1.subVectors(shoulder, end), out);
      basis(this.bone(arm.hand), end, way, out);
      if (arm.sign < 0) weapon.setPosition(end);
    }
    if ('fistR' in this.at) basis(this.bone('fistR'), palm.setFromMatrixPosition(weapon), haft.setFromMatrixColumn(weapon, 2), hint.setFromMatrixColumn(this.bone('foreR'), 2));
    if ('fistL' in this.at) {
      const hand = this.bone('handL');
      haft.setFromMatrixColumn(hand, 0).lerp(way.setFromMatrixColumn(weapon, 2), both);
      basis(this.bone('fistL'), palm.setFromMatrixPosition(hand), haft, hint.setFromMatrixColumn(this.bone('foreL'), 2));
    }
    if (s.door && 'door' in this.at) this.bone('door').multiplyMatrices(chest, turned(turn, this.door, 0, 0).setPosition(s.door[0], s.door[1], s.door[2]));
    if ('drill' in this.at) this.bone('drill').multiplyMatrices(this.bone('foreL'), turned(turn, this.drill, 0, 0));
    // The flask is there while it is drunk from, and the weapon is out of the way for as long.
    const drinks = q[AT.flask] > 0.5;
    const f = this.bone('flask').copy(this.bone('handR'));
    if (!drinks) f.scale(v1.setScalar(GONE));
    else weapon.scale(v1.setScalar(GONE));
    this.bone('weapon').copy(weapon);
    this.bone('off')
      .multiplyMatrices(root, turned(turn, q[AT.off_yaw], q[AT.off_pitch], q[AT.off_roll]))
      .copyPosition(this.bone('handL'));
  }

  /** Bones that no longer hang together: seven numbers each, in order. */
  loose(a: number[], b: number[], t: number): void {
    for (let i = 0; i * 7 < a.length; i++) {
      v1.fromArray(a, i * 7).lerp(v2.fromArray(b, i * 7), t);
      q1.fromArray(a, i * 7 + 3).slerp(q2.fromArray(b, i * 7 + 3), t);
      this.M[i].compose(v1, q1, ONE);
    }
    this.bone('flask').makeScale(GONE, GONE, GONE);
  }
}

/** A cloth as the art describes it. Which of these there are depends on its kind. */
export interface ClothShape {
  kind: 'skirt' | 'cloak' | 'tabard' | 'apron';
  /** An apron hangs before (1) or behind (-1), and keeps this far from the bones of the legs. */
  side?: number;
  reach?: number;
  bone: string;
  nu: number;
  nv: number;
  split?: number | boolean;
  waist: number[];
  hem: number[];
  length: number;
  folds: number;
  fold: number;
  tatter: number;
  width: number;
  flare: number;
  collar: number;
  /** How high up it begins; for a cloak, the place. */
  top: number | number[];
}
/** What moves a cloth: how hard it is blown back, how far to the left it is swung, and where in its flapping it is. */
export interface Air {
  wind: number;
  side: number;
  flap: number;
}

const { sin, cos, max, min, abs, PI } = Math;
const TAU = PI * 2;
const inverse = new Matrix4();
const legs = [0, 1].map(() => [new Vector3(), new Vector3(), new Vector3()]);
const LEG_BONES = [
  ['thighL', 'shinL', 'footL'],
  ['thighR', 'shinR', 'footR'],
];

/** Fills `points` with where a cloth is, in the space of the bone it hangs from. */
export function drape(c: ClothShape, rig: Rig, air: Air, points: Float32Array): void {
  const { nu, nv } = c;
  const { wind, side, flap } = air;
  let o = 0;
  if (c.kind === 'cloak') {
    const top = c.top as number[];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const w = c.width * (0.8 + c.flare * 3.2 * v ** 1.2) * (1 + 0.04 * sin(v * 5 + flap * TAU));
      const gust = v * (0.05 + wind * 0.55);
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1;
        const edge = 1 - (v > 0.9 ? c.tatter * abs(sin(u * 9.1 + 0.7) * sin(u * 5.3)) : 0);
        const dr = Math.sqrt(max(0, cos(u * PI * 0.5)));
        points[o++] = top[0] + (1 - dr) * 0.17 * (1 - v * 0.5) * c.collar - gust - 0.05 * v * dr + 0.022 * v * sin(u * 11 + flap * TAU) + 0.03 * v * v * sin(flap * TAU + v * 3);
        points[o++] = u * w + side * v * v * 0.5;
        points[o++] = top[2] - v * c.length * edge + v * v * (wind * 0.28 + abs(side) * 0.1);
      }
    }
    return;
  }
  inverse.copy(rig.bone('pelvis')).invert();
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) legs[k][i].setFromMatrixPosition(rig.bone(LEG_BONES[k][i])).applyMatrix4(inverse);
  if (c.kind === 'tabard') {
    const kx = max(legs[0][1].x, legs[1][1].x);
    const fx = max(legs[0][2].x, legs[1][2].x);
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const lim = kx * min(1, v * 1.35) + (fx - kx) * max(0, v - 0.75) + 0.125;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        points[o++] = max(0.17 + 0.06 * v - 0.02 * abs(u - 0.5), lim) + 0.012 * v * sin(flap * TAU + u * 6);
        points[o++] = (u - 0.5) * (0.22 - 0.03 * v) + side * v * v * 0.25;
        points[o++] = 0.07 - v * (0.58 + 0.05 * sin(u * 17));
      }
    }
    return;
  }
  if (c.kind === 'apron') {
    const s = c.side!;
    const top = c.top as number;
    const gust = s > 0 ? -0.1 * wind : 0.42 * wind;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu - 0.5;
        let y = u * c.width * (1 + c.flare * v);
        // A torn hem, the same rags every time
        const rag = v > 0.55 ? ((v - 0.55) / 0.45) * c.tatter * (0.5 + 0.5 * sin(i * 2.7 + s) * sin(i * 1.13 + 0.4)) : 0;
        const z = top - v * c.length * (1 - rag);
        // How far the nearer leg stands out at this height; between the two it bridges the gap.
        const wl = min(1, max(0, 0.5 + y * 3.4));
        let lean = 0;
        let shove = 0;
        for (let q = 0; q < 2; q++) {
          const [hp, knee, foot] = legs[q];
          const share = q ? 1 - wl : wl;
          const upper = z > knee.z;
          const t = upper ? min(1, max(0, (hp.z - z) / max(hp.z - knee.z, 0.05))) : min(1, (knee.z - z) / max(knee.z - foot.z, 0.05));
          const lx = upper ? hp.x + (knee.x - hp.x) * t : knee.x + (foot.x - knee.x) * t;
          const ly = upper ? (knee.y - hp.y) * t : knee.y - hp.y + (foot.y - knee.y) * t;
          lean = q ? max(lean, lx * s * (0.35 + 0.65 * share)) : lx * s * (0.35 + 0.65 * share);
          shove += ly * share;
        }
        const round = Math.sqrt(max(0.15, 1 - (y / (c.waist[1] * 1.45)) ** 2));
        const out = max(c.waist[0] * (0.35 + 0.65 * round) + 0.05 * v, (lean + c.reach! * (0.6 + 0.4 * round)) * min(1, 0.55 + v * 1.6));
        y += (shove * 0.45 + side * 0.22 * v) * v;
        points[o++] = s * (out + c.fold * min(1, v * 4) * sin(u * 2 * c.folds + s * 2 + v + flap * TAU * 0.5) + v * v * max(-0.04, gust));
        points[o++] = y;
        points[o++] = z + v * v * max(0, gust) * 0.5;
      }
    }
    return;
  }
  const { waist, hem, length, folds, fold, tatter } = c;
  const top = c.top as number;
  const reach = 0.095;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const e = v ** 0.8;
    const a = waist[0] + (hem[0] - waist[0]) * e;
    const b = waist[1] + (hem[1] - waist[1]) * e;
    const push = reach * min(1, v * 3);
    const k = 0.9 * min(1, v * 2.2);
    for (let i = 0; i <= nu; i++) {
      const th = (TAU * i) / nu;
      const cs = cos(th);
      const sn = sin(th);
      const z = top - v * length * (1 - tatter * (0.5 + 0.5 * sin(th * 7 + 1.3) * sin(th * 13)));
      const f = 1 + fold * folds * 0.9 * v * sin(folds * th + 0.6);
      let x = cs * a * f;
      let lx = 0;
      let ly = 0;
      const wl = min(1, max(0, 0.5 + 0.95 * sn));
      for (let q = 0; q < 2; q++) {
        const [hp, knee, foot] = legs[q];
        const share = q ? 1 - wl : wl;
        if (z > knee.z) {
          const t = min(1, max(0, (hp.z - z) / max(hp.z - knee.z, 0.05)));
          lx += (hp.x + (knee.x - hp.x) * t) * share;
          ly += (knee.y - hp.y) * t * share;
        } else {
          const t = min(1, (knee.z - z) / max(knee.z - foot.z, 0.05)) * 0.7;
          lx += (knee.x + (foot.x - knee.x) * t) * share;
          ly += (knee.y - hp.y + (foot.y - knee.y) * t) * share;
        }
      }
      x += lx * 0.55 * v;
      x += max(0, lx + push - x) * max(0, cs) * k;
      x += min(0, lx - push - x) * max(0, -cs) * k;
      points[o++] = x - wind * 0.12 * v * v;
      points[o++] = sn * b * f + (ly * 0.6 + side * 0.18) * v;
      points[o++] = z;
    }
  }
}
