/** A chest with legs. It has no poses painted for it: it stands on its own four feet, and everything it does is worked out here. */
import * as THREE from 'three';
import { attackOf, attackPhase } from '../../sim/combat';
import type { EnemyState, Entity } from '../../sim/types';
import { ELITE_COLORS } from '../config';
import { type Glaze, clad } from './cast';
import type { Where } from './figure';
import type { Foot } from './gait';
import type { Model, Skin } from './load';
import { basis } from './rig';

const BONES = ['body', 'lid', 't0', 't1', 't2', 'u0', 'u1', 'u2', 'u3', 'l0', 'l1', 'l2', 'l3'];
/** The box itself, and where its legs come out: front left, front right, back left, back right. It looks along −y. */
const DEEP = 0.72;
const HIGH = 0.44;
const HIPS = [
  [0.5, -0.24],
  [-0.5, -0.24],
  [0.5, 0.24],
  [-0.5, 0.24],
].map(([x, y]) => new THREE.Vector3(x, y, 0.1));
const UPPER = 0.27;
const LOWER = 0.4;
/** Where its feet want to be: ahead, and to the left. */
const HOME = [
  [0.42, 0.66],
  [0.42, -0.66],
  [-0.4, 0.68],
  [-0.4, -0.68],
];
const TONGUE = [0.22, 0.22, 0.25];
const LEAP = 0.75;
/** How high it carries the box, in metres. */
const TALL = 0.31;

const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const rad = Math.PI / 180;
const shade = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const HURT = new THREE.Color(0.55, 0.12, 0.06);
const COLD = new THREE.Color(0.55, 0.72, 0.95);
const ALIGHT = new THREE.Color(1.15, 0.72, 0.42);
const Z = new THREE.Vector3(0, 0, 1);

/** How it stands: height, tilt forwards, tilt sideways, how far open, how far the tongue is out and which way it swings. */
interface Stance {
  high: number;
  pitch: number;
  roll: number;
  ahead: number;
  open: number;
  tongue: number;
  wag: number;
  droop: number;
}
interface Paw {
  x: number;
  y: number;
  h: number;
  fromX: number;
  fromY: number;
  /** How far through a step it is; 1: it stands. */
  t: number;
}

export class MimicFigure {
  readonly group = new THREE.Group();
  readonly glaze: Glaze = { thin: { value: 0 }, aura: { value: new THREE.Color(0.022, 0.025, 0.032) } };
  readonly tall = 1.2;
  readonly edge = null;
  lift = 0;
  clip = 'idle';
  steps: Foot[] = [];
  private readonly bones: THREE.Bone[];
  private readonly skeleton: THREE.Skeleton;
  private readonly hide: THREE.MeshStandardMaterial;
  private readonly now: Stance = { high: 0.02, pitch: 0, roll: 0, ahead: 0, open: 0, tongue: 0, wag: 0, droop: 0 };
  private readonly paws: Paw[] = HOME.map(() => ({ x: 0, y: 0, h: 0, fromX: 0, fromY: 0, t: 1 }));
  private yaw: number;
  private last: { x: number; y: number } | null = null;
  private readonly speed = new THREE.Vector2();
  private flash = 0;
  private knock = 0;
  private sideways = 0;

  constructor(model: Model<unknown>, skin: Skin, env: THREE.Texture, e: { facing: number; elite?: string | null }) {
    this.bones = BONES.map(() => {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      return b;
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    // Model: looks along −y, up is z. World: looks along x, up is y.
    const upright = new THREE.Group();
    upright.rotation.x = -Math.PI / 2;
    const ahead = new THREE.Group();
    ahead.rotation.z = Math.PI / 2;
    upright.add(ahead);
    ahead.add(...this.bones);
    this.hide = clad(skin, env, this.glaze);
    const body = new THREE.SkinnedMesh(model.geometry('body'), this.hide);
    const low = new THREE.SkinnedMesh(model.geometry('low'), shade);
    for (const m of [body, low]) {
      m.bind(this.skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      ahead.add(m);
    }
    body.receiveShadow = low.castShadow = true;
    this.group.add(upright);
    this.yaw = e.facing;
    if (e.elite) this.glaze.aura.value.set(ELITE_COLORS[e.elite as keyof typeof ELITE_COLORS]).multiplyScalar(0.85);
  }

  get facing(): number {
    return this.yaw;
  }
  get walking(): boolean {
    return this.speed.length() > 0.4;
  }
  hit(dir: number, hard = 1): void {
    this.flash = 1;
    const from = wrap(dir - this.yaw);
    this.knock -= Math.cos(from) * 0.34 * hard;
    this.sideways += Math.sin(from) * 0.3 * hard;
  }
  spot(bone: string, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(x, y, z).applyMatrix4(this.bones[Math.max(0, BONES.indexOf(bone))].matrixWorld);
  }

  /** What it does now, and how fast to go over to it. */
  private act(e: Entity, t: number, seconds: number, moving: boolean): { to: Stance; rate: number } {
    this.lift = 0;
    const to: Stance = { high: TALL, pitch: 0, roll: 0, ahead: 0, open: 0.12, tongue: 0.2, wag: 0, droop: 0.4 };
    if (e.action === 'dead') {
      this.clip = 'death';
      const k = clamp01(t / 0.45);
      const jerk = Math.max(0, 1 - t / 1.1) * Math.sin(t * 31);
      return { to: { high: 0.02, pitch: -0.05 + jerk * 0.05, roll: 0.1 * k + jerk * 0.06, ahead: 0, open: 1.15 + jerk * 0.1, tongue: 0.95, wag: 0.35, droop: 1.35 }, rate: 11 };
    }
    if (e.action === 'stagger') {
      this.clip = 'hurt';
      return { to: { ...to, high: TALL * 0.75, pitch: -0.2, roll: Math.sin(t * 13) * 0.1, open: 0.75, tongue: 0.7, wag: Math.sin(t * 15) * 0.5, droop: 1 }, rate: 16 };
    }
    if (e.action === 'attack') {
      const def = attackOf(e);
      const { phase, progress: p } = attackPhase(def, t);
      const leap = def.shape === 'charge';
      this.clip = leap ? 'trick' : 'attack1';
      if (phase === 'windup') {
        // Back on its haunches, and its mouth comes open: that is all the warning there is
        const k = smooth(p);
        const shake = Math.sin(t * 46) * 0.018 * k;
        return leap
          ? { to: { ...to, high: TALL - 0.17 * k, pitch: 0.1 * k + shake, ahead: -0.16 * k, open: 0.16 + 0.3 * k, tongue: 0.12, wag: shake * 5, droop: 0.2 }, rate: 20 }
          : { to: { ...to, high: TALL + 0.05 * k, pitch: -0.34 * k + shake, ahead: -0.14 * k, open: 0.15 + 1.05 * k, tongue: 0.4 + 0.4 * k, wag: Math.sin(t * 19) * 0.3, droop: 0.2 }, rate: 20 };
      }
      if (leap && phase === 'active') {
        this.lift = Math.sin(Math.PI * p) * LEAP;
        return { to: { ...to, high: TALL - 0.04, pitch: -0.32 + 0.62 * p, open: 1.15 * Math.sin(Math.PI * Math.min(1, p * 1.15)), tongue: 0.9, wag: Math.sin(t * 24) * 0.25, droop: -0.5 }, rate: 26 };
      }
      if (phase === 'active') return { to: { ...to, high: TALL - 0.05, pitch: 0.24, ahead: 0.3, open: p < 0.4 ? 0.9 : 0, tongue: 0.1, droop: 0 }, rate: 40 };
      const k = smooth(clamp01(p * 1.4));
      const worry = Math.sin(t * 30) * 0.09 * (1 - k); // it shakes what it has hold of
      return { to: { ...to, high: TALL - 0.09 * (1 - k), pitch: 0.2 * (1 - k), roll: worry, ahead: 0.2 * (1 - k), open: 0.02 + 0.1 * k, tongue: 0.2 * k, wag: worry * 3 }, rate: 18 };
    }
    this.clip = moving ? 'walk' : 'idle';
    if (moving) return { to: { ...to, open: 0.32 + 0.16 * Math.sin(seconds * 15), tongue: 0.75, wag: Math.sin(seconds * 9.5) * 0.45, droop: 0.55, pitch: 0.05 }, rate: 14 };
    return { to: { ...to, high: TALL + Math.sin(seconds * 2.3) * 0.012, open: 0.2 + 0.07 * Math.sin(seconds * 2.3), tongue: 0.5, wag: Math.sin(seconds * 3.1) * 0.3, droop: 0.75 }, rate: 10 };
  }

  update(e: Entity, pos: Where, seconds: number, dt: number, late = 0): void {
    const t = Math.max(0, e.actionTime - late);
    const turn = wrap(e.facing - this.yaw);
    this.yaw += this.last ? turn * (1 - Math.exp(-15 * dt)) : turn;
    const [cos, sin] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    // Ahead and to the left, as places on the floor
    const at = (ahead: number, left: number) => ({ x: pos.x + cos * ahead + sin * left, y: pos.y + sin * ahead - cos * left });
    if (!this.last) for (const [i, p] of this.paws.entries()) Object.assign(p, at(HOME[i][0], HOME[i][1]));
    if (dt > 0) {
      const k = 1 - Math.exp(-14 * dt);
      const last = this.last ?? pos;
      this.speed.x += ((pos.x - last.x) / dt - this.speed.x) * k;
      this.speed.y += ((pos.y - last.y) / dt - this.speed.y) * k;
    }
    this.last = { x: pos.x, y: pos.y };
    const pace = this.speed.length();

    const { to, rate } = this.act(e, t, seconds, e.moving && pace > 0.25);
    const k = dt > 0 ? 1 - Math.exp(-rate * dt) : 1;
    const s = this.now;
    for (const key of Object.keys(s) as (keyof Stance)[]) s[key] += (to[key] - s[key]) * k;
    this.knock *= Math.exp(-9 * dt);
    this.sideways *= Math.exp(-9 * dt);
    this.walk(at, dt, pace, e.action === 'dead');

    const wet = pos.wet ? 0.12 : 0;
    const trot = this.paws[0].t < 1 ? Math.sin(this.paws[0].t * Math.PI) : this.paws[1].t < 1 ? -Math.sin(this.paws[1].t * Math.PI) : 0;
    const body = new THREE.Matrix4()
      .makeTranslation(0, -s.ahead, s.high + Math.abs(trot) * 0.03)
      .multiply(new THREE.Matrix4().makeRotationX(s.pitch + this.knock))
      .multiply(new THREE.Matrix4().makeRotationY(s.roll + this.sideways + trot * 0.035));
    const put = (bone: string, m: THREE.Matrix4) => {
      const b = this.bones[BONES.indexOf(bone)];
      b.matrix.copy(m);
      b.matrixWorldNeedsUpdate = true;
    };
    put('body', body);
    put('lid', body.clone().multiply(new THREE.Matrix4().makeTranslation(0, DEEP / 2, HIGH)).multiply(new THREE.Matrix4().makeRotationX(-Math.max(0, s.open))));
    // The tongue lies in the box, and comes out over the edge of it.
    const joint = body
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(0, 0.18 - s.tongue * 0.38, HIGH - 0.05))
      .multiply(new THREE.Matrix4().makeRotationX(90 * rad))
      .multiply(new THREE.Matrix4().makeRotationZ(90 * rad));
    TONGUE.forEach((long, i) => {
      // Local x is up, y is to the side: it curls down, and swings
      joint.multiply(new THREE.Matrix4().makeRotationY((i ? s.droop * 0.55 : -0.12) * Math.min(1, s.tongue * 1.6))).multiply(new THREE.Matrix4().makeRotationX(s.wag * (0.4 + i * 0.3) * s.tongue));
      put(`t${i}`, joint);
      joint.multiply(new THREE.Matrix4().makeTranslation(0, 0, long));
    });
    this.legs(body, cos, sin, pos, wet);

    this.group.position.set(pos.x, this.lift - wet, pos.y);
    this.group.rotation.y = -this.yaw;
    this.group.updateMatrixWorld(true);
    this.flash = Math.max(0, this.flash - dt * 7);
    const foe = e as EnemyState;
    if (e.action !== 'dead' && foe.chill > 0) this.hide.color.copy(COLD);
    else if (e.action !== 'dead' && foe.burn > 0) this.hide.color.copy(ALIGHT);
    else this.hide.color.setScalar(e.action === 'dead' ? Math.max(0.5, 1 - Math.max(0, t - 1.5) * 0.3) : 1);
    this.hide.emissive.copy(HURT).multiplyScalar(this.flash * 0.9);
  }

  /** Two feet at a time, crosswise: a pair steps when it has been left behind and the other pair stands. */
  private walk(at: (ahead: number, left: number) => { x: number; y: number }, dt: number, pace: number, dead: boolean): void {
    this.steps = [];
    const long = Math.max(0.105, 0.24 - pace * 0.05);
    const lead = long * 0.75 + 0.05;
    const home = (i: number) => {
      const spread = dead ? 1.12 : 1;
      const h = at(HOME[i][0] * spread, HOME[i][1] * spread);
      return { x: h.x + this.speed.x * lead, y: h.y + this.speed.y * lead };
    };
    for (const pair of [
      [0, 3],
      [1, 2],
    ]) {
      const other = pair[0] === 0 ? this.paws[1] : this.paws[0];
      if (this.paws[pair[0]].t >= 1 && other.t >= 1 && this.lift === 0) {
        const off = Math.max(...pair.map((i) => Math.hypot(this.paws[i].x - home(i).x, this.paws[i].y - home(i).y)));
        if (off > 0.13 + pace * 0.03) for (const i of pair) Object.assign(this.paws[i], { fromX: this.paws[i].x, fromY: this.paws[i].y, t: 0 });
      }
      for (const i of pair) {
        const p = this.paws[i];
        if (this.lift > 0) {
          // In the air they trail along under it
          Object.assign(p, home(i), { t: 1, h: 0 });
          continue;
        }
        if (p.t >= 1) continue;
        p.t = Math.min(1, p.t + dt / long);
        const to = home(i);
        const k = smooth(p.t);
        p.x = p.fromX + (to.x - p.fromX) * k;
        p.y = p.fromY + (to.y - p.fromY) * k;
        p.h = Math.sin(p.t * Math.PI) * 0.12;
        if (p.t >= 1) {
          p.h = 0;
          this.steps.push({ x: p.x, y: p.y } as Foot);
        }
      }
    }
  }

  private legs(body: THREE.Matrix4, cos: number, sin: number, pos: Where, wet: number): void {
    const hip = new THREE.Vector3();
    const foot = new THREE.Vector3();
    const along = new THREE.Vector3();
    const pole = new THREE.Vector3();
    const knee = new THREE.Vector3();
    this.paws.forEach((p, i) => {
      const side = HIPS[i].x > 0 ? 1 : -1;
      hip.copy(HIPS[i]).applyMatrix4(body);
      const [dx, dy] = [p.x - pos.x, p.y - pos.y];
      const ahead = dx * cos + dy * sin;
      const left = dx * sin - dy * cos;
      foot.set(left, -ahead, this.lift > 0 ? 0.06 : p.h + 0.03 - wet * 0);
      along.copy(foot).sub(hip);
      const far = Math.min(UPPER + LOWER - 0.006, Math.max(0.16, along.length()));
      along.normalize();
      foot.copy(hip).addScaledVector(along, far);
      // Knees out to the side and up, like a crab's
      pole.set(side, HIPS[i].y > 0 ? 0.35 : -0.35, 1.1).addScaledVector(along, -along.dot(pole)).normalize();
      const a = (UPPER * UPPER - LOWER * LOWER + far * far) / (2 * far);
      knee.copy(hip).addScaledVector(along, a).addScaledVector(pole, Math.sqrt(Math.max(0, UPPER * UPPER - a * a)));
      const out = new THREE.Vector3(side, 0, 0);
      const set = (bone: string, from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3) => {
        const b = this.bones[BONES.indexOf(bone)];
        basis(b.matrix, from, to.clone().sub(from), hint);
        b.matrixWorldNeedsUpdate = true;
      };
      set(`u${i}`, hip, knee, Z);
      set(`l${i}`, knee, foot, out);
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.hide.dispose();
    this.skeleton.dispose();
  }
}
