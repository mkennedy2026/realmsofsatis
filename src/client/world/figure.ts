/** One figure in the world. What it does comes from the rules; how it gets from one pose to the next is worked out here. */
import * as THREE from 'three';
import type { Look } from '../../meta/characters';
import { BREATH, CHAINS, LAVA, MOUNTAIN } from '../../sim/kingSpecials';
import { RISE_TIME, SINK_TIME } from '../../sim/ai';
import { FADE_TIME } from '../../sim/bosses';
import { attackOf, attackPhase, servantSize } from '../../sim/combat';
import type { BaseId } from '../../sim/data/arms';
import { CLASSES } from '../../sim/data/classes';
import type { AbilityDef } from '../../sim/data/skills';
import { RAISES, type RaiseId } from '../../sim/data/worn';
import { kitOf } from '../../sim/items';
import { readyTime } from '../../sim/player';
import type { Entity, Gear, PlayerState, Slot } from '../../sim/types';
import { HERO_MODEL_CLASSES } from '../assets';
import { ELITE_COLORS } from '../config';
import { type Arms, type Cast, type Glaze, clad } from './cast';
import { between, entrance } from './entrance';
import { type Foot, Gait, type Walk } from './gait';
import { CLOTH_DYE, dye, HeroLook } from './heroLook';
import type { Skin } from './load';
import { AT, type Air, type ClothShape, POSE_SIZE, type Pose, Rig, drape, mix } from './rig';

/** Poses in wind-up, blow and recovery, for an ordinary blow and for the other way some have of reaching you. */
type Parts = readonly [number, number, number];
const SWING: Partial<Record<Cast['name'], Parts>> = { mage: [2, 2, 3], warlock: [2, 2, 3], archer: [2, 2, 3], crossbow: [2, 2, 3], armored: [3, 3, 3], warlord: [3, 3, 3], twin: [3, 3, 3], furnaceguard: [3, 3, 3], minerboss: [3, 3, 3], kingdong: [3, 3, 3], deepminer: [3, 3, 3], sentinelstone: [3, 3, 3] };
const USUAL: Parts = [2, 3, 2];
const TRICK: Partial<Record<Cast['name'], Parts>> = { skeleton: [2, 3, 2], bandit: [2, 1, 2], armored: [2, 4, 2], twin: [2, 4, 2], furnaceguard: [2, 2, 3], deepminer: [3, 2, 3] };
/** Seconds it takes to fall. */
const FALL = 0.75;
const APART = 0.95;
/** How much larger than its kind an elite is. */
const GROWN = 1.13;
/** How far wading takes one down, how high a leap goes, and from how high up an ambush drops, in metres. */
const WADE = 0.15;
const LEAP = 0.75;
const ROOF = 6;
/** How far into coming out of hiding the living let go of the ceiling. */
const LETS_GO = 0.45;

const DEG = 180 / Math.PI;
const G = 9.8;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** The dead climb out of the ground, and sailors out of the water. The living wait overhead. */
export const dropsIn = (e: Entity, inWater: boolean): boolean => e.kind === 'enemy' && !inWater && e.type !== 'skeleton' && e.type !== 'sailor' && e.type !== 'bonecaller';

/** Something that lags behind, swings past and comes to rest. */
class Spring {
  at = 0;
  v = 0;
  constructor(
    private stiff: number,
    private damp: number,
  ) {}
  set(stiff: number, damp: number): void {
    this.stiff = stiff;
    this.damp = damp;
  }
  step(goal: number, dt: number): number {
    // In short steps, or one slow frame would throw it across the room.
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((goal - this.at) * this.stiff - this.v * this.damp) * h;
      this.at += this.v * h;
    }
    return this.at;
  }
}

/** Poses with the moments at which they are reached. */
interface Track {
  at: number[];
  poses: Pose[];
}
/** Passes through every pose without a corner, and without ever swinging past one. */
function sample(out: Pose, { at, poses }: Track, t: number): Pose {
  const n = at.length;
  let k = 0;
  while (k < n - 2 && at[k + 1] <= t) k++;
  const [t1, t2] = [at[k], at[k + 1]];
  const h = t2 - t1;
  const u = clamp((t - t1) / h, 0, 1);
  const [a, b] = [poses[k], poses[k + 1]];
  const before = k > 0 ? poses[k - 1] : null;
  const after = k < n - 2 ? poses[k + 2] : null;
  const h0 = before ? t1 - at[k - 1] : 1;
  const h2 = after ? at[k + 2] - t2 : 1;
  const u2 = u * u;
  const u3 = u2 * u;
  for (let i = 0; i < POSE_SIZE; i++) {
    const s = (b[i] - a[i]) / h;
    const s0 = before ? (a[i] - before[i]) / h0 : 0;
    const s2 = after ? (after[i] - b[i]) / h2 : 0;
    const m1 = s0 * s > 0 ? (2 * s0 * s) / (s0 + s) : 0;
    const m2 = s2 * s > 0 ? (2 * s2 * s) / (s2 + s) : 0;
    out[i] = (2 * u3 - 3 * u2 + 1) * a[i] + (u3 - 2 * u2 + u) * h * m1 + (3 * u2 - 2 * u3) * b[i] + (u3 - u2) * h * m2;
  }
  return out;
}

/** What the feet have to do with it. walk: they carry the body. stand: they step to where the pose has them. loose: they are off the ground. */
type Legs = 'walk' | 'stand' | 'loose';

/** Those with a fire inside. */
const BURNING: ReadonlySet<string> = new Set(['furnaceguard', 'minerboss', 'kingdong', 'deepminer', 'sentinelstone']);

const shade = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0, 1), 1.9);
/** Robes are broad and catch much light: dyed this much deeper than they were painted, they match the swatch. */
const DEEP = 2.2;
const string = new THREE.LineBasicMaterial({ color: 0xa79c86 });
const HURT = new THREE.Color(0.55, 0.12, 0.06);
const COLD = new THREE.Color(0.55, 0.72, 0.95);
const ALIGHT = new THREE.Color(1.15, 0.72, 0.42);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const m1 = new THREE.Matrix4();

interface Held {
  base: BaseId;
  part: string;
  bone: string;
  mesh: THREE.Mesh;
  tip: number;
  foot: number;
}

export interface Where {
  x: number;
  y: number;
  /** Whether that is in the water. */
  wet: boolean;
}

export class Figure {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly gait: Gait;
  readonly glaze: Glaze = { thin: { value: 0 }, aura: { value: new THREE.Color(0, 0, 0) }, heat: { value: 1 } };
  /** How high off the floor it is, in metres, and how far into it. */
  lift = 0;
  sunk = 0;
  /** What it is doing, by the name of its poses, and how far through a blow (0..3), or -1. */
  clip = '';
  blow = -1;
  /** How tall it stands, for what is shown over its head. */
  readonly tall: number;

  private readonly upright = new THREE.Group();
  private readonly bones: THREE.Bone[];
  private readonly skeleton: THREE.Skeleton;
  private readonly cloths: { mesh: THREE.Mesh; shape: ClothShape; points: Float32Array }[] = [];
  private readonly metals: THREE.MeshStandardMaterial[] = [];
  private readonly heroLook?: HeroLook;
  private iron: THREE.MeshStandardMaterial | null = null;
  private readonly held: Partial<Record<Slot, Held>> = {};
  private readonly tracks = new Map<string, Track>();
  /** The bow's string, and the arrow on it. */
  private bow: { line: THREE.Line; arrow: THREE.Mesh; tall: number; x: number } | null = null;
  /** What hangs from the left hand and swings: how it leans, and for the captain where the end of it drags. */
  private hang: { group: THREE.Object3D; long: number; ahead: Spring; side: Spring } | null = null;
  private drag: { x: number; y: number } | null = null;

  private readonly want: Pose = new Float32Array(POSE_SIZE);
  private readonly shown: Pose = new Float32Array(POSE_SIZE);
  /** What was left between the old pose and the new when it changed over; it melts away. */
  private readonly gap: Pose = new Float32Array(POSE_SIZE);
  private melt = 1;
  private meltFor = 0.12;
  private legs: Legs = 'stand';
  private walk: Walk | null = null;
  private hold = 0.1;
  private yaw: number;
  private turning = 0;
  /** Turned by what it does, and not by where it looks. */
  private forced: number | null = null;
  private solid = 1;
  /** Until wraiths have a figure of their own they are skeletons that can be seen through. */
  private readonly wraith: boolean;
  private flash = 0;
  private fresh = true;
  private lastAction = '';
  private lastTime = 0;
  /** Which of the ways to make this blow, and the one before. */
  private way = 0;
  private wound = false;
  private readonly air: Air = { wind: 0, side: 0, flap: 0 };
  private readonly gust = new Spring(46, 9);
  private readonly swish = new Spring(40, 7);
  private readonly weaponYaw = new Spring(120, 11);
  private readonly weaponPitch = new Spring(120, 10);
  private readonly offYaw = new Spring(130, 13);
  private readonly offRoll = new Spring(120, 11);
  private readonly flinch = new Spring(210, 17);
  private readonly reel = new Spring(210, 17);
  private readonly squat = new Spring(150, 17);
  /** How freely the arms sway: not at all in the middle of a blow. */
  private free = 1;
  private wasUp = false;
  private readonly grown: number;

  constructor(
    readonly cast: Cast,
    private readonly arms: Arms | null,
    e: { facing: number; kind?: string; elite?: string | null; champion?: true; raise?: RaiseId; look?: Look },
    private readonly studio = false,
  ) {
    this.group.name = cast.name;
    this.rig = new Rig(cast.bones, cast.rig);
    this.wraith = !!e.raise && !!RAISES[e.raise].bolts;
    this.grown = e.champion || e.raise ? servantSize(e) : e.elite ? GROWN : 1;
    this.gait = new Gait(cast.rig, cast.scale * this.grown, e.kind === 'player');
    this.tall = (cast.rig.hip_h + cast.rig.spine + cast.rig.neck[2] + 0.34) * cast.scale * this.grown;
    this.bones = cast.bones.map(() => {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      return b;
    });
    this.skeleton = new THREE.Skeleton(
      this.bones,
      this.bones.map(() => new THREE.Matrix4()),
    );
    const { upright } = this;
    upright.rotation.x = -Math.PI / 2;
    upright.scale.setScalar(cast.scale * this.grown);
    for (const b of this.bones) upright.add(b);
    const makeMaterial = (skin: Skin) => this.metal(clad(skin, cast.env, this.glaze, studio));
    const own = makeMaterial(cast.skin);
    // Open fabric folds and rolled collars need their lining from the overhead camera.
    if (cast.head) own.side = THREE.DoubleSide;
    const body = new THREE.SkinnedMesh(cast.body, own);
    const low = new THREE.SkinnedMesh(cast.low, shade);
    for (const m of [body, low]) {
      m.bind(this.skeleton, new THREE.Matrix4());
      m.boundingSphere = SPHERE;
      upright.add(m);
    }
    body.receiveShadow = true;
    body.castShadow = studio;
    low.visible = !studio;
    low.castShadow = true;
    const hero = cast.head && HERO_MODEL_CLASSES.find(id => id === cast.name);
    let clothDye: ((colour?: string) => void) | undefined;
    if (hero && cast.body.hasAttribute('dyed')) clothDye = dye(own, cast.dyeFrom ? cast.dyeFrom * DEEP : CLOTH_DYE, true, true);
    if (cast.cloth) {
      const wool = makeMaterial(cast.cloth);
      if (hero) {
        const drapes = dye(wool, CLOTH_DYE, true);
        const robe = clothDye;
        clothDye = (colour) => {
          drapes(colour);
          robe?.(colour);
        };
      }
      wool.side = THREE.DoubleSide;
      wool.shadowSide = THREE.DoubleSide;
      cast.cloths.forEach((shape, k) => {
        const g = cast.weave[k].clone();
        const points = new Float32Array((shape.nu + 1) * (shape.nv + 1) * 3);
        g.setAttribute('position', new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage));
        const mesh = new THREE.Mesh(g, wool);
        mesh.name = 'cloth';
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = true;
        this.bones[cast.bones.indexOf(shape.bone)].add(mesh);
        this.cloths.push({ mesh, shape, points });
      });
    }
    if (hero && cast.head) {
      this.heroLook = new HeroLook(hero, cast.head, this.bones[cast.bones.indexOf('head')], makeMaterial, clothDye, cast.hideHair);
      this.heroLook.set(e.look);
    }
    if (cast.name === 'dutchman') this.drag = { x: 0, y: 0 };
    this.group.add(upright);
    this.yaw = e.facing;
    this.want.set(cast.clips.idle[0]);
    this.shown.set(this.want);
    if (e.elite) {
      const c = new THREE.Color(ELITE_COLORS[e.elite as keyof typeof ELITE_COLORS]);
      this.glaze.aura.value.copy(c).multiplyScalar(0.85);
    } else if (this.wraith) this.glaze.aura.value.setRGB(0.3, 0.13, 0.55);
    else if (cast.name === 'dutchman') this.glaze.aura.value.setRGB(0.045, 0.19, 0.185);
    else if (e.kind === 'player') this.glaze.aura.value.setRGB(0.05, 0.055, 0.07);
    // Beaten iron has an edge at every dent: along each the light would be drawn like white wire.
    else if (BURNING.has(cast.name)) this.glaze.aura.value.setRGB(0.006, 0.007, 0.01);
    else this.glaze.aura.value.setRGB(0.022, 0.025, 0.032);
  }

  private metal(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    this.metals.push(m);
    return m;
  }

  // ---- what it holds ------------------------------------------------------

  /** Puts these in its hands. */
  carry(gear: Gear): void {
    for (const slot of ['weapon', 'offhand'] as const) if (this.held[slot]?.base !== gear[slot].base) this.take(slot, gear[slot].base);
  }

  /** Changes the head and dyes without rebuilding the figure. */
  restyle(look: Look): void {
    this.heroLook?.set(look);
  }

  private take(slot: Slot, base: BaseId): void {
    if (!this.arms) return;
    const { model, skin, env } = this.arms;
    this.iron ??= this.metal(clad(skin, env, this.glaze, this.studio));
    this.held[slot]?.mesh.removeFromParent();
    const part = base === 'heater' && this.cast.name === 'paladin' ? 'crossed' : base;
    const info = model.parts[part] as unknown as { bone: string; tip: number; foot: number };
    const mesh = new THREE.Mesh(model.geometry(part), this.iron);
    mesh.castShadow = mesh.receiveShadow = true;
    this.held[slot] = { base, part, bone: info.bone, mesh, tip: info.tip, foot: info.foot };
    if (slot === 'offhand') {
      this.hang?.group.removeFromParent();
      this.hang = null;
    }
    if (info.bone === 'hang') {
      const group = new THREE.Object3D();
      group.matrixAutoUpdate = false;
      group.add(mesh);
      this.upright.add(group);
      this.hang?.group.removeFromParent();
      this.hang = { group, long: base === 'charm' ? 0.6 : 0.56, ahead: new Spring(17, 1.7), side: new Spring(17, 1.7) };
    } else this.bones[this.cast.bones.indexOf(info.bone)].add(mesh);
    const heft = info.bone === 'weapon' ? { shortsword: 1.35, wand: 1.6, cudgel: 1.25, broadsword: 0.7, maul: 0.6, mace: 0.85 }[base as string] : undefined;
    if (heft) {
      this.weaponYaw.set(120 * heft, 11 * Math.sqrt(heft));
      this.weaponPitch.set(120 * heft, 10 * Math.sqrt(heft));
    }
    const bow = model.meta.bows[base];
    if (slot === 'weapon') {
      this.bow?.line.geometry.dispose();
      this.bow?.line.removeFromParent();
      this.bow?.arrow.removeFromParent();
      this.bow = null;
    }
    if (bow) {
      const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), string);
      line.frustumCulled = false;
      const arrow = new THREE.Mesh(model.geometry('arrow'), this.iron);
      arrow.castShadow = true;
      arrow.matrixAutoUpdate = false;
      const at = this.bones[this.cast.bones.indexOf('off')];
      at.add(line, arrow);
      this.bow = { line, arrow, tall: bow.tall, x: -0.11 * bow.curl };
    }
  }

  // ---- what it does -------------------------------------------------------

  /** A blow has landed on it, coming from this side. */
  hit(dir: number, hard = 1): void {
    this.flash = 1;
    const from = wrap(dir - this.yaw);
    this.flinch.v += Math.cos(from) * 210 * hard;
    this.reel.v += Math.sin(from) * 170 * hard;
  }

  /** Where a point fixed to a bone is, in the world. */
  spot(bone: string, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(x, y, z).applyMatrix4(this.bones[this.cast.bones.indexOf(bone)].matrixWorld);
  }
  /** The part of its weapon that cuts, if it has one. */
  get edge(): [number, number] | null {
    const w = this.held.weapon;
    if (w) return w.bone === 'weapon' && w.tip > 0.5 ? [w.tip * 0.4, w.tip] : null;
    return this.cast.edge[1] ? this.cast.edge : null;
  }
  get facing(): number {
    return this.yaw;
  }
  /** Which feet came down in the last frame. */
  get steps(): readonly Foot[] {
    return this.gait.fell;
  }
  /** Whether it is walking, by its legs. */
  get walking(): boolean {
    return this.legs === 'walk' && this.gait.pace > 0.4;
  }

  private loop(clip: string, f: number): void {
    const c = this.cast.clips[clip];
    const n = c.length;
    const at = ((f % n) + n) % n;
    const i = Math.floor(at);
    const key = `~${clip}`;
    let t = this.tracks.get(key);
    // One more at either end, so that it goes round without a corner
    if (!t) this.tracks.set(key, (t = { at: [-1, ...c.map((_, j) => j), n, n + 1], poses: [c[n - 1], ...c, c[0], c[1 % n]] }));
    void i;
    sample(this.want, t, at);
  }
  private along(clip: string, f: number): void {
    const c = this.cast.clips[clip];
    const at = clamp(f, 0, c.length - 1);
    if (c.length === 1) return void this.want.set(c[0]);
    let t = this.tracks.get(clip);
    if (!t) this.tracks.set(clip, (t = { at: c.map((_, j) => j), poses: c }));
    sample(this.want, t, at);
  }

  /** A blow, drawn out over its three parts so that the blade lands when the rules say it does. t runs from 0 to 3. */
  private swing(clip: string, parts: Parts, t: number, way = 0, wound = false): void {
    const key = `${clip} ${way} ${wound}`;
    let track = this.tracks.get(key);
    if (!track) {
      const [w, b, r] = parts;
      const c = way ? this.cast.alts[clip][way - 1] : this.cast.clips[clip];
      const rest = this.cast.clips.idle[0];
      track = { at: [0], poses: [wound ? c[w - 1] : rest] };
      const add = (at: number, p: Pose) => {
        track!.at.push(at);
        track!.poses.push(p);
      };
      if (wound) add(0.86, c[w - 1]);
      else for (let i = 0; i < w; i++) add(((i + 1) / w) * 0.86, c[i]);
      for (let i = 0; i < b; i++) add(1 + (i + 0.5) / b, c[w + i]);
      for (let i = 0; i < r; i++) add(2 + (i + 0.6) / (r + 0.5), c[w + b + i]);
      add(3, rest);
      this.tracks.set(key, track);
    }
    sample(this.want, track, t);
  }

  /** Begins a blow: one of the ways to make it, and never the same twice running. */
  private choose(clip: string, e: Entity): void {
    const n = 1 + (this.cast.alts[clip]?.length ?? 0);
    if (n < 2) this.way = 0;
    else {
      const pick = Math.floor((Math.sin(e.id * 12.9898 + this.count * 78.233) * 43758.5453) % n);
      const next = (Math.abs(pick) + n) % n;
      this.way = next === this.way ? (next + 1) % n : next;
    }
    this.count++;
  }
  private count = 0;

  /** Sets the pose it should be in, and says what the feet have to do with it. Returns how fast to go over to it. */
  private act(e: Entity, t: number, seconds: number, wet: boolean): number {
    const { cast } = this;
    const { clips } = cast;
    const began = e.action !== this.lastAction || t < this.lastTime - 1e-4;
    this.legs = 'stand';
    this.walk = null;
    this.hold = 0.1;
    this.lift = this.sunk = 0;
    this.forced = null;
    this.blow = -1;
    const idle = () => {
      this.clip = 'idle';
      this.loop('idle', seconds * 2.6 + e.id * 1.7);
      this.hold = 0.085;
      return 0.17;
    };
    const player = e.kind === 'player' ? e : null;

    switch (e.action) {
      case 'intro': {
        if (e.kind !== 'enemy') return idle();
        const p = entrance(e);
        const salute = between(p, 0.06, 0.48) - between(p, 0.68, 1);
        this.clip = 'intro';
        this.want.set(clips.idle[0]);
        if (e.type === 'minerboss') {
          const buried = 1 - between(p, 0, 0.46);
          this.sunk = this.tall * buried;
          mix(this.want, this.want, clips.erupt[0], 1 - between(p, 0.32, 0.58));
          mix(this.want, this.want, clips.brandish[0], between(p, 0.34, 0.61) - between(p, 0.76, 1));
        } else if (e.type === 'kingdong') {
          const kneel = 1 - between(p, 0.06, 0.39);
          const raise = between(p, 0.24, 0.54) - between(p, 0.61, 0.71);
          const slam = between(p, 0.61, 0.71) - between(p, 0.79, 1);
          mix(this.want, this.want, clips.kneel[0], kneel);
          mix(this.want, this.want, clips.pound[2], raise);
          mix(this.want, this.want, clips.pound[5], slam);
        } else if (e.type === 'warlord') {
          // Hoist the hammer, then drive it home with both hands.
          const slam = between(p, 0.49, 0.59) - between(p, 0.7, 1);
          mix(this.want, this.want, clips.attack2[2], salute);
          mix(this.want, this.want, clips.attack2[5], slam);
          this.want[AT.drop] += 0.14 * slam;
        } else if (e.type === 'twin') {
          // Opposed sword salutes. Use spawn parity, not frame order, for handedness.
          const side = e.id % 2 ? -1 : 1;
          this.want[AT.handR + 2] += 0.44 * salute;
          this.want[AT.weapon_pitch] -= 52 * salute;
          this.want[AT.chest_yaw] += side * 32 * salute;
          this.want[AT.head_pitch] += 24 * Math.sin(2 * Math.PI * p);
        } else if (e.type === 'bonecaller') {
          // The dead surface fingertips first, then the sickle beckons.
          this.sunk = this.tall * 0.91 * (1 - between(p, 0, 0.49));
          mix(this.want, this.want, clips.call[1], salute);
          this.want[AT.off_roll] += 42 * salute * Math.sin(4 * Math.PI * p);
        } else if (e.type === 'dutchman') {
          // Drift down on a spiral, coat flying, cutlass drawn.
          this.lift = 2.35 * (1 - between(p, 0.08, 0.82));
          this.forced = e.facing + Math.PI * 2 * (1 - between(p, 0, 0.73));
          mix(this.want, this.want, clips.call[0], salute);
          this.want[AT.wind] = salute;
        }
        return 0.1;
      }
      case 'dead':
        this.clip = 'death';
        this.legs = 'loose';
        if (!cast.fall.length) this.along('death', smoothOut(t / FALL) * (clips.death.length - 1));
        return 0.1;
      case 'stagger': {
        if (cast.name === 'minerboss' && e.staggerFor >= 2) {
          this.clip = 'stuck';
          const progress = clamp(t / e.staggerFor, 0, 1);
          this.along('stuck', progress * (clips.stuck.length - 1));
          mix(this.want, this.want, clips.idle[0], between(progress, 0.85, 1));
          return 0.07;
        }
        this.clip = 'hurt';
        const back = clamp((t / Math.max(0.2, e.staggerFor) - 0.5) / 0.5, 0, 1);
        mix(this.want, clips.hurt[0], clips.idle[0], smooth(back));
        this.want[AT.chest_roll] += Math.sin(t * 7) * 5 * (1 - back);
        this.hold = 0.16;
        return 0.07;
      }
      case 'sunk':
        idle();
        this.sunk = 2.2;
        this.legs = 'loose';
        return 0;
      case 'rise': {
        idle();
        const k = clamp(t / RISE_TIME, 0, 1);
        if (dropsIn(e, wet)) {
          const fall = Math.max(0, k - LETS_GO) / (1 - LETS_GO);
          this.lift = ROOF * (1 - fall * fall);
          this.legs = 'loose';
          // Knees up and arms out on the way down
          this.want[AT.drop] += 0.1;
          for (const f of [AT.footL, AT.footR]) this.want[f + 2] += 0.2;
          this.want[AT.handR + 1] -= 0.14;
          this.want[AT.handL + 1] += 0.14;
          this.want[AT.handR + 2] += 0.2;
          this.want[AT.handL + 2] += 0.2;
        } else {
          this.sunk = (1 - k ** 0.7) * 2.1;
          this.legs = 'loose';
          // It pulls itself out by its arms
          const pull = Math.sin(k * Math.PI);
          this.want[AT.chest_pitch] += 26 * pull;
          this.want[AT.handL] += 0.14 * pull;
          this.want[AT.handL + 2] += 0.34 * pull;
          this.want[AT.chest_roll] += Math.sin(k * 9) * 9 * (1 - k);
        }
        return 0;
      }
      case 'sink':
        idle();
        this.sunk = clamp(t / SINK_TIME, 0, 1) ** 1.6 * 2.1;
        this.want[AT.chest_pitch] += 14 * clamp(t / SINK_TIME, 0, 1);
        this.legs = 'loose';
        return 0.1;
      case 'vanish':
        if (cast.name === 'minerboss') {
          // Below the floor throughout relocation (1.1s); break through on the tremor's last beat.
          this.clip = 'tunnel';
          this.legs = 'loose';
          this.sunk = this.tall * 1.35 * (between(t, 0.12, 0.61) - between(t, 1.66, 1.9));
          mix(this.want, clips.delve[0], clips.erupt[0], between(t, 0.7, 1.4));
          return 0.13;
        }
        return idle();
      case 'call':
        this.clip = 'call';
        mix(this.want, clips.call[0], clips.call[1], 0.5 - 0.5 * Math.cos(t * 9));
        return 0.16;
      case 'roar':
        if (cast.name === 'kingdong') {
          this.clip = 'roar';
          mix(this.want, clips.roar[0], clips.roar[1], 0.5 - 0.5 * Math.cos(t * 13));
          return 0.14;
        }
        this.clip = 'attack2';
        mix(this.want, clips.attack2[1], clips.attack2[2], 0.5 - 0.5 * Math.cos(t * 13));
        return 0.14;
      case 'kingSpecial': {
        if (e.kind !== 'enemy' || !e.special) return idle();
        if (e.special.kind === 'breath') {
          const draw = between(t, 0.08, BREATH.windup);
          const out = e.special.phase === 'rest' ? between(t - (e.special.restAt ?? t), 0.03, 0.9) : 0;
          this.clip = 'roar';
          mix(this.want, clips.kneel[0], clips.roar[1], draw * (1 - out));
          mix(this.want, this.want, clips.idle[0], out);
          this.want[AT.chest_pitch] += (e.special.phase === 'active' ? 19 + Math.sin(t * 30) * 2.3 : -17 * draw) * (1 - out);
          return 0.08;
        }
        if (e.special.kind === 'chains') {
          this.clip = 'call';
          if (t < CHAINS.reel) {
            const toss = between(t, CHAINS.windup - 0.17, CHAINS.windup + 0.12);
            mix(this.want, clips.call[0], clips.call[1], toss);
            this.want[AT.chest_pitch] -= 12 * (toss - between(t, CHAINS.windup + CHAINS.travel, CHAINS.reel));
          } else {
            this.clip = 'pound';
            mix(this.want, clips.call[1], clips.pound[2], between(t, CHAINS.reel, CHAINS.slam - 0.22));
            mix(this.want, this.want, clips.pound[5], between(t, CHAINS.slam - 0.19, CHAINS.slam));
            mix(this.want, this.want, clips.idle[0], between(t, CHAINS.slam + 0.12, CHAINS.slam + 1));
          }
          return 0.08;
        }
        if (e.special.kind === 'lava') {
          const draw = between(t, 0, LAVA.windup - 0.12);
          const spit = between(t, LAVA.windup - 0.12, LAVA.windup + 0.12);
          const ease = e.special.phase === 'rest' ? between(t - (e.special.restAt ?? t), 0, 0.85) : 0;
          this.clip = 'roar';
          mix(this.want, clips.idle[0], clips.roar[1], draw * (1 - ease));
          this.want[AT.chest_pitch] += (25 * spit - 18 * draw) * (1 - ease);
          return 0.09;
        }
        if (e.special.kind === 'roof') {
          this.clip = 'roar';
          const rest = e.special.phase === 'rest' ? between(t - (e.special.restAt ?? t), 0, 0.75) : 0;
          mix(this.want, clips.roar[0], clips.roar[1], 0.5 - 0.5 * Math.cos(t * 9));
          mix(this.want, this.want, clips.idle[0], rest);
          return 0.13;
        }
        if (e.special.kind === 'drop') {
          const { windup, air, fall } = MOUNTAIN;
          const since = t - windup;
          this.clip = 'pound';
          if (e.special.phase === 'warn') {
            mix(this.want, clips.idle[0], clips.kneel[0], between(t, 0.04, windup - 0.14));
            this.lift = 1.9 * between(t, windup - 0.14, windup);
          } else if (e.special.airborne) {
            const down = clamp((since - air + fall) / fall, 0, 1);
            this.lift = 12 * (1 - down ** 1.45);
            this.legs = 'loose';
            mix(this.want, clips.pound[2], clips.pound[5], between(down, 0.5, 1));
          } else mix(this.want, clips.pound[5], clips.idle[0], between(t - (e.special.restAt ?? t), 0.18, 1.05));
          return 0.05;
        }
        this.clip = 'kneel';
        const active = e.special.phase === 'active';
        mix(this.want, clips.idle[0], clips.kneel[0], active ? 0.43 : e.special.phase === 'warn' ? between(t, 0, 0.43) : 1 - between(t - (e.special.restAt ?? t), 0, 0.6));
        this.want[AT.chest_pitch] += active ? 28 : 12;
        this.want[AT.chest_roll] -= active ? 15 : 8;
        if (active) this.walkAs('walk', 0.82);
        return 0.09;
      }
      case 'charge': {
        if (!player) return idle();
        this.clip = 'heavy';
        const full = readyTime(player);
        this.along('heavy', Math.min(1, smooth(Math.min(1, t / full)) + 0.0001));
        // At the full it trembles
        if (t > full) this.want[AT.weapon_pitch] += Math.sin(seconds * 47) * 0.8;
        if (e.moving) this.walkAs('walk', 0.6);
        return 0.13;
      }
      case 'skill':
        if (!player || !clips.skill) return idle();
        if (began) this.way = 0;
        this.clip = 'skill';
        this.swing('skill', [1, 1, 2], this.phase(kitOf(player).skill!, t));
        this.hold = 0.14;
        return 0.09;
      case 'ability': {
        const def = player && kitOf(player).ability;
        if (!def) return idle();
        idle();
        this.clip = 'ability';
        this.able(def, this.phase(def, t), t);
        return 0.07;
      }
      case 'drink': {
        if (!player) return idle();
        this.clip = 'drink';
        const long = kitOf(player).flask.duration;
        this.along('drink', t < 0.24 ? smooth(t / 0.24) : t > long - 0.24 ? smooth(clamp((long - t) / 0.24, 0, 1)) : 1.5 - 0.5 * Math.cos((t - 0.24) * 9));
        if (t > long - 0.08) this.want[AT.flask] = 0;
        if (e.moving) this.walkAs('walk', 0.5);
        return 0.13;
      }
      case 'roll': {
        if (!player) return idle();
        const { roll } = kitOf(player);
        this.legs = 'loose';
        if (CLASSES[player.classId].roll.step) {
          this.clip = 'step';
          this.want.set(cast.carriage.walk);
          this.want[AT.chest_pitch] += 24;
          this.want[AT.wind] = 0.8;
          this.want[AT.footL] += 0.36;
          this.want[AT.footR] -= 0.36;
          this.want[AT.footR + 2] += 0.12;
          return 0.05;
        }
        this.clip = 'roll';
        this.along('roll', (t / roll.duration) * (clips.roll.length - 1));
        return 0.06;
      }
      case 'attack':
        return this.strike(e, t, began);
    }
    if (player && player.parried > 0) {
      this.clip = 'parry';
      this.along('parry', 1 - clamp((player.parried - 0.04) / 0.2, 0, 1));
      this.hold = 0.14;
      return 0.045;
    }
    if (e.action === 'block') {
      this.clip = 'block';
      this.loop('block', seconds * 1.6);
      if (e.moving) this.walkAs('blockwalk');
      return 0.09;
    }
    // A reversal can have a tick at zero, and remote positions trail their action flags.
    // Finish the stride while the rendered body is still travelling instead of restarting it.
    if (e.moving || (player && this.clip === 'walk' && this.gait.speed > 0.65)) {
      this.clip = 'walk';
      this.want.set(cast.carriage.walk);
      this.walkAs('walk');
      return 0.17;
    }
    return idle();
  }

  /** An ability, made of the poses there are and what sets it apart from them. at: how far into it, from 0 to 3. */
  private able(def: AbilityDef, at: number, t: number): void {
    const { want, cast } = this;
    const { clips } = cast;
    // How far into it he is: up as he winds up, held while it goes off, and gone again as he gets over it.
    const k = at < 1 ? smooth(at) : at < 2 ? 1 : 1 - smooth(at - 2);
    const between = !!def.dash && t >= def.dash.from && t < def.dash.to;
    const arms = (side: 'handL' | 'handR', x: number, y: number, z: number): void => {
      want[AT[side]] += x * k;
      want[AT[side] + 1] += y * k;
      want[AT[side] + 2] += z * k;
    };
    this.hold = 0.13;
    switch (def.kind) {
      case 'rush':
        // Everything behind the shield, and his legs as fast as they will go.
        this.along('block', 0);
        want[AT.chest_pitch] += 22 * k;
        want[AT.drop] += 0.1 * k;
        arms('handL', 0.14, 0, 0.02);
        if (between) this.walkAs('walk');
        return;
      case 'thrust':
        // Hand back at the hip, then the whole arm behind the point, one foot far out in front.
        if (at < 1) mix(want, clips.idle[0], clips.attack1[0], smooth(at) * 0.6);
        arms('handR', at < 1 ? -0.16 : 0.42, 0.06, at < 1 ? 0 : 0.12);
        want[AT.weapon_pitch] += (at < 1 ? 0 : -8) * k;
        want[AT.chest_yaw] += (at < 1 ? -24 : 26) * k;
        want[AT.chest_pitch] += (at < 1 ? 4 : 20) * k;
        want[AT.drop] += 0.14 * k;
        want[AT.footR] += 0.36 * k;
        want[AT.footL] -= 0.32 * k;
        this.legs = 'loose';
        return;
      case 'judge':
        return this.swing('heavy', SWING[cast.name] ?? USUAL, at);
      case 'shout':
        arms('handR', 0.02, -0.12, 0.66);
        want[AT.weapon_pitch] += 45 * k;
        arms('handL', 0.04, 0.2, 0.1);
        want[AT.chest_pitch] -= 12 * k;
        want[AT.head_pitch] -= 16 * k;
        return;
      case 'shelter':
        mix(want, clips.idle[0], clips.block[0], k);
        arms('handL', 0.04, -0.04, 0.4);
        want[AT.head_pitch] -= 10 * k;
        return;
      case 'hands':
        mix(want, clips.idle[0], clips.drink[1], k);
        want[AT.flask] = 0;
        return;
      case 'flame':
        // The staff goes right across, and the fire off the end of it.
        this.swing('attack1', SWING[cast.name] ?? USUAL, at);
        want[AT.chest_yaw] += (at < 1 ? 46 * smooth(at) : at < 2 ? 46 - 92 * (at - 1) : -46 * (1 - smooth(at - 2)));
        return;
      case 'freeze':
      case 'dread':
        this.swing('skill', [1, 1, 2], at);
        want[AT.chest_pitch] += (def.kind === 'freeze' ? 14 : -8) * k;
        arms('handL', 0, 0.12, def.kind === 'freeze' ? -0.1 : 0.34);
        return;
      case 'frenzy':
      case 'harvest':
        this.swing('heavy', SWING[cast.name] ?? USUAL, at);
        arms('handL', def.kind === 'harvest' ? 0.16 - 0.34 * Math.max(0, Math.min(1, at - 1)) : 0.1, 0.1, 0.3);
        return;
      case 'step':
        want.set(cast.carriage.walk);
        want[AT.chest_pitch] += 28;
        want[AT.wind] = 1;
        want[AT.footL] += 0.4;
        want[AT.footR] -= 0.4;
        this.legs = 'loose';
        this.clip = 'step';
        return;
      case 'rain':
        // As a full draw, but leaning back to send it over their heads.
        this.swing('heavy', SWING[cast.name] ?? USUAL, at);
        want[AT.chest_pitch] -= 34 * k;
        want[AT.head_pitch] -= 14 * k;
        return;
      case 'spring':
        this.swing('attack1', SWING[cast.name] ?? USUAL, at);
        this.legs = 'loose';
        this.lift = between ? Math.sin(((t - def.dash!.from) / (def.dash!.to - def.dash!.from)) * Math.PI) * 0.42 : 0;
        want[AT.footL] += 0.2 * k;
        want[AT.footR] += 0.12 * k;
        want[AT.footL + 2] += 0.16 * k;
        return;
      case 'snare':
        want[AT.drop] += 0.36 * k;
        want[AT.chest_pitch] += 42 * k;
        want[AT.head_pitch] -= 10 * k;
        arms('handL', 0.2, -0.14, -0.42);
        want[AT.footL] += 0.2 * k;
        want[AT.footR] -= 0.18 * k;
    }
  }

  private walkAs(gait: string, vigour = 1): void {
    const w = this.cast.gait[gait] ?? this.cast.gait.walk;
    this.legs = 'walk';
    this.walk = vigour === 1 ? w : { ...w, arm: (w.arm ?? 0.05) * vigour * 0.4, lean: (w.lean ?? 9) * vigour * 0.5 };
  }

  /** Where in a blow it is: 0 to 1 winding up, to 2 while it lands, to 3 getting over it. */
  private phase(def: Parameters<typeof attackPhase>[0], t: number): number {
    const { phase, progress } = attackPhase(def, t);
    return (phase === 'windup' ? 0 : phase === 'active' ? 1 : 2) + progress;
  }

  private strike(e: Entity, t: number, began: boolean): number {
    const { name, clips } = this.cast;
    const def = attackOf(e);
    const at = this.phase(def, t);
    this.blow = at;
    this.hold = 0.13;
    if (began) this.wound = e.kind === 'player' && e.heavy && this.lastAction === 'charge';
    if (e.kind === 'enemy') {
      if (def.shape === 'whirl' || def.shape === 'throw') return this.heave(e, def.shape === 'whirl', at);
      if (name === 'kingdong' && e.move > 0) {
        this.clip = e.move === 1 ? 'pound' : 'rift';
        this.swing(this.clip, [3, 3, 3], at);
        return 0.1;
      }
      const trick = e.move > 0 && clips.trick ? TRICK[name] : undefined;
      if (trick) {
        this.clip = 'trick';
        const runs = trick[1] === 4;
        if (runs && at >= 1 && at < 2) {
          // Shoulder down behind the shield, and his legs as fast as they will carry him
          const f = (e.walked / 1.7) * 4;
          const c = clips.trick;
          const i = Math.floor(f) % 4;
          mix(this.want, c[2 + i], c[2 + ((i + 1) % 4)], f % 1);
          this.walkAs('walk');
          this.walk = { ...this.walk, lean: 0, arm: 0, twist: 3, lift: 0.16 };
        } else this.swing('trick', trick, at);
        if (def.pounce && at > 1 && at < 2) {
          this.lift = Math.sin((at - 1) * Math.PI) * LEAP;
          this.legs = 'loose';
        }
        return 0.1;
      }
      if ((name === 'warlord' || name === 'minerboss') && def.shape === 'charge') {
        this.clip = 'attack3';
        const c = clips.attack3;
        if (at < 1) mix(this.want, clips.idle[0], c[at < 0.45 ? 0 : 1], smooth(Math.min(1, at < 0.45 ? at / 0.45 : 1)));
        if (at < 1 && at >= 0.45) mix(this.want, c[0], c[1], smooth(Math.min(1, (at - 0.45) / 0.35)));
        else if (at >= 2) mix(this.want, c[6], at < 2.6 ? c[7] : clips.idle[0], at < 2.6 ? smooth((at - 2) / 0.6) : smooth((at - 2.6) / 0.4));
        else if (at >= 1) {
          const f = (e.walked / 2.3) * 4;
          const i = Math.floor(f) % 4;
          mix(this.want, c[2 + i], c[2 + ((i + 1) % 4)], f % 1);
          this.walkAs('walk');
          this.walk = { ...this.walk, lean: 0, arm: 0, twist: 4, lift: 0.17 };
        }
        return 0.12;
      }
    }
    const heavy = e.kind === 'player' && e.heavy;
    // Forehand and backhand, for those who have both
    const second = e.kind === 'player' ? !heavy && e.combo % 2 === 0 && !!clips.attack2 : (name === 'warlord' || name === 'bonecaller') && e.move > 0;
    const clip = heavy ? 'heavy' : second ? 'attack2' : 'attack1';
    if (began) this.choose(clip, e);
    this.clip = `${clip} ${this.count}`;
    this.swing(clip, SWING[name] ?? USUAL, at, Math.min(this.way, this.cast.alts[clip]?.length ?? 0), this.wound);
    return this.wound ? 0.04 : 0.085;
  }

  /** The captain and his anchor: hauled back, let go, hauled in. While it goes round, so does he. */
  private heave(e: Entity, whirl: boolean, at: number): number {
    const c = this.cast.clips.throw;
    if (whirl && at >= 1 && at < 2) {
      this.clip = 'spin';
      this.want.set(this.cast.clips.spin[0]);
      this.legs = 'loose';
      // His left hand points where the anchor is.
      const hand = Math.atan2(this.want[AT.handL + 1], this.want[AT.handL]);
      this.forced = e.facing - 2.2 + (at - 1) * attackOf(e).turns! * Math.PI * 2 + hand;
      return 0.1;
    }
    this.clip = 'throw';
    let track = this.tracks.get(whirl ? 'haul' : 'throw');
    if (!track) {
      const rest = this.cast.clips.idle[0];
      track = whirl ? { at: [0, 0.42, 0.9, 2, 2.4, 2.75, 3], poses: [rest, c[0], c[1], c[3], c[3], c[4], rest] } : { at: [0, 0.42, 0.9, 1.18, 1.9, 2.3, 2.75, 3], poses: [rest, c[0], c[1], c[2], c[2], c[3], c[4], rest] };
      this.tracks.set(whirl ? 'haul' : 'throw', track);
    }
    sample(this.want, track, at);
    return 0.12;
  }

  /**
   * One frame on. late: how long ago the rules' last tick was due to be shown in full, so that poses move between ticks as places do.
   */
  update(e: Entity, pos: Where, seconds: number, dt: number, late = 0): void {
    if (e.kind === 'player') this.heroLook?.set(e.look);
    const t = Math.max(0, e.actionTime - late);
    const { cast, want, shown, gap } = this;
    const was = this.clip;
    const meltFor = this.act(e, t, seconds, pos.wet);
    this.lastAction = e.action;
    this.lastTime = t;
    if (e.kind === 'player') this.carry(e.gear);

    // Turn the model, never the simulated aim. The same spring follows local and remote heroes.
    const goal = this.forced ?? e.facing;
    const turn = wrap(goal - this.yaw);
    const turningFreely = e.action === 'idle' || e.action === 'move' || e.action === 'drink';
    if (this.fresh || this.forced !== null || (e.kind === 'player' && (!turningFreely || e.parried > 0))) {
      this.yaw += turn;
      this.turning = 0;
    } else if (e.kind === 'player') {
      // Closed-form critically damped turn. Shed momentum directed away from a new target.
      const rate = 29;
      const decay = Math.exp(-rate * dt);
      const speed = turn * this.turning > 0 ? Math.sign(turn) * Math.min(Math.abs(this.turning), rate * Math.abs(turn)) : 0;
      const change = (rate * turn - speed) * dt;
      this.yaw += turn - (turn + change) * decay;
      this.turning = (speed + rate * change) * decay;
    } else this.yaw += turn * ease(15, dt);

    // Down from a leap or a fall: the knees take it.
    const up = this.lift > 0.05;
    if (this.wasUp && !up && dt > 0) this.squat.v += 3.6;
    this.wasUp = up;

    if (this.clip !== was && !this.fresh) {
      for (let i = 0; i < POSE_SIZE; i++) gap[i] = shown[i] - want[i];
      // Turned right over in a roll, he need not unwind.
      for (const k of [AT.root_pitch, AT.root_yaw, AT.root_roll]) gap[k] -= Math.round(gap[k] / 360) * 360;
      for (const k of [AT.footL, AT.footR]) gap[k] = gap[k + 1] = 0; // the gait sees to those
      gap[AT.flask] = gap[AT.nock] = 0;
      this.melt = 0;
      this.meltFor = Math.max(0.001, meltFor);
    }
    this.melt = Math.min(1, this.melt + dt / this.meltFor);
    const left = 1 - smooth(this.melt);
    shown.set(want);
    if (left > 0) for (let i = 0; i < POSE_SIZE; i++) shown[i] += gap[i] * left;

    this.stoke(e, t, seconds);
    const body = { x: pos.x, y: pos.y, yaw: this.yaw };
    if (e.action === 'intro') this.gait.reset(body, shown);
    else this.gait.update(body, shown, dt, this.legs === 'walk' ? this.walk : null, this.legs === 'loose' ? 1 : 0, this.hold);
    if (e.action !== 'intro') this.sway(e, dt);

    const apart = e.action === 'dead' && cast.fall.length > 0;
    if (apart) {
      const f = Math.min(cast.fall.length - 1.001, (t / APART) * (cast.fall.length - 1));
      const i = Math.floor(f);
      this.rig.loose(cast.fall[i], cast.fall[i + 1], f - i);
    } else {
      this.rig.pose(shown);
      this.offTheFloor();
    }
    if (cast.name === 'deepminer' && (this.clip !== 'trick' || this.blow < 0.22 || this.blow >= 1)) {
      this.rig.bone('off').scale(v3.setScalar(1e-4));
    }
    this.dangle(e, body, dt, apart);
    this.bones.forEach((b, i) => {
      b.matrix.copy(this.rig.M[i]);
      b.matrixWorldNeedsUpdate = true;
    });
    this.weave(e, t, seconds, dt, apart);
    if (this.bow) this.stringBow();

    const stepping = e.kind === 'player' && this.clip === 'step';
    this.solid = stepping ? 0.12 : e.action === 'vanish' && cast.name !== 'minerboss' ? clamp(1 - t / FADE_TIME, 0, 1) : Math.min(1, this.solid + dt * (e.kind === 'player' ? 9 : 5));
    this.glaze.thin.value = 1 - this.solid * (this.wraith ? 0.62 : 1);
    const wade = pos.wet && e.action !== 'dead' && e.action !== 'roll' ? WADE : pos.wet && e.action === 'dead' ? 0.05 : 0;
    this.deep += (wade - this.deep) * (this.fresh ? 1 : ease(12, dt));
    this.group.position.set(pos.x, this.lift - this.sunk - this.deep, pos.y);
    this.group.rotation.y = -this.yaw;
    this.group.visible = e.action !== 'sunk' && this.solid > 0.02 &&
      !(e.kind === 'enemy' && e.action === 'kingSpecial' && e.special?.airborne && this.lift > 10);
    this.group.updateMatrixWorld(true);

    this.flash = Math.max(0, this.flash - dt * 7);
    const worn = e.action === 'dead' ? Math.max(0.5, 1 - Math.max(0, t - 1.5) * 0.3) : 1;
    const cold = e.kind === 'enemy' && e.chill > 0 && e.action !== 'dead';
    const alight = e.kind === 'enemy' && e.burn > 0 && e.action !== 'dead';
    for (const m of this.metals) {
      if (cold) m.color.copy(COLD);
      else if (alight) m.color.copy(ALIGHT);
      else m.color.setScalar(worn);
      if (m.userData.pigment) m.color.multiply(m.userData.pigment as THREE.Color);
      m.emissive.copy(HURT).multiplyScalar(this.flash * 0.9);
      if (e.kind === 'enemy' && e.type === 'kingdong' && e.action !== 'dead') {
        if (e.molten) { m.emissive.r += 0.095; m.emissive.g += 0.009; }
      }
    }
    this.fresh = false;
  }
  private deep = 0;

  /** The fire in those who carry one: it breathes, swells before a blow, and goes out with them. */
  private stoke(e: Entity, t: number, seconds: number): void {
    const heat = this.glaze.heat!;
    if (e.kind !== 'enemy' || !BURNING.has(e.type)) return;
    const { blow, rig } = this;
    let k = 1 + 0.1 * Math.sin(seconds * 2.6 + e.id) + 0.05 * Math.sin(seconds * 11 + e.id * 2);
    if (e.type === 'minerboss') {
      if (e.action === 'intro') rig.drill = entrance(e) * 2160;
      else if (this.clip === 'attack3' || this.clip === 'tunnel') rig.drill = t * 1440;
    }
    rig.door = 0;
    if (e.action === 'dead') k *= Math.max(0.03, 1 - t / 1.6) ** 2;
    else if (blow >= 0) {
      const opens = !!attackOf(e).opens;
      const swell = blow < 1 ? smooth(blow) : blow < 2 ? 1 : 1 - smooth(blow - 2);
      k += swell * (opens ? 1.7 : 0.6);
      // Flung open as the blast goes, and hauled shut again before he can fight on.
      if (opens) rig.door = 118 * smooth(clamp((blow - 0.94) / 0.3, 0, 1)) * (1 - smooth(clamp((blow - 2.72) / 0.26, 0, 1)));
    }
    if (e.type === 'kingdong' && e.action !== 'dead') {
      if (e.molten) k *= 3.5;
      else if (e.action === 'intro') {
        const p = entrance(e);
        k *= 1 + 3 * (between(p, 0.59, 0.7) - between(p, 0.74, 0.94));
      }
    }
    heat.value = k;
  }

  /** Arms and what is in them lag behind a turn, dip with every step, and give when struck. */
  private sway(e: Entity, dt: number): void {
    const { gait, shown } = this;
    const calm = e.action === 'idle' || e.action === 'move' || e.action === 'block' || e.action === 'charge' || e.action === 'drink' || e.action === 'call';
    this.free += ((calm ? 1 : 0) - this.free) * ease(calm ? 7 : 30, dt);
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const ahead = gait.ax * c + gait.ay * s;
    const right = -gait.ax * s + gait.ay * c;
    for (const f of gait.fell) {
      const k = this.legs === 'walk' ? 1 : 0.5;
      this.weaponPitch.v -= 46 * k * Math.min(1.3, 0.4 + gait.speed / 3.4);
      this.offRoll.v += f.side * 34 * k;
    }
    const spin = clamp(gait.spin, -9, 9) * DEG;
    const yaw = this.weaponYaw.step(clamp(spin * 0.05, -26, 26) - clamp(right * 0.5, -9, 9), dt);
    const pitch = this.weaponPitch.step(clamp(ahead * 0.55, -13, 13), dt);
    const oy = this.offYaw.step(clamp(spin * 0.03, -15, 15), dt);
    const or = this.offRoll.step(clamp(right * 0.3, -6, 6), dt);
    const { free } = this;
    const pace = gait.pace * free;
    const beat = gait.phase * Math.PI * 2;
    const poise = e.kind === 'player' && e.action === 'block' ? 0.35 : 1;
    shown[AT.weapon_yaw] += (yaw * free + 5.5 * Math.cos(beat + 0.5) * pace) * poise;
    shown[AT.weapon_pitch] += (pitch * free + 3.2 * Math.sin(beat * 2 + 0.4) * pace) * poise;
    shown[AT.weapon_roll] += 4 * Math.sin(beat) * pace * poise;
    shown[AT.off_yaw] += (oy * free - 4 * Math.cos(beat + 0.3) * pace) * poise;
    shown[AT.off_roll] += (or * free + 3 * Math.sin(beat) * pace) * poise;
    shown[AT.off_pitch] += 2.5 * Math.sin(beat * 2 + 1.1) * pace * poise;
    // Leaning into a start and against a stop
    if (this.legs !== 'loose') {
      shown[AT.chest_pitch] += clamp(ahead * 0.42, -9, 10);
      shown[AT.chest_roll] += clamp(right * 0.32, -8, 8) + clamp(gait.speed * gait.spin * 0.9, -7, 7);
    }
    const pitchBack = this.flinch.step(0, dt);
    const rollBack = this.reel.step(0, dt);
    if (e.action !== 'dead') {
      shown[AT.chest_pitch] += clamp(pitchBack, -20, 20);
      shown[AT.head_pitch] += clamp(pitchBack * 0.6, -14, 14);
      shown[AT.chest_roll] += clamp(rollBack, -16, 16);
      const knees = clamp(this.squat.step(0, dt), 0, 0.3);
      shown[AT.drop] += knees;
      shown[AT.chest_pitch] += knees * 70;
    }
  }

  /** A long staff would go through the floor when its owner crouches: the hand gives way instead. */
  private offTheFloor(): void {
    const w = this.held.weapon;
    if (!w || w.foot > -0.6 || w.bone !== 'weapon' || this.legs === 'loose') return;
    const m = this.rig.bone('weapon').elements;
    const low = m[14] + w.foot * m[10];
    const high = m[14] + w.tip * m[10];
    const under = Math.min(low, high) - 0.012;
    if (under >= 0) return;
    this.shown[AT.handR + 2] -= under;
    this.rig.pose(this.shown);
  }

  /** What hangs from the left hand. */
  private dangle(e: Entity, body: { x: number; y: number; yaw: number }, dt: number, apart: boolean): void {
    const { gait } = this;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    if (this.hang) {
      const { group, long, ahead, side } = this.hang;
      const fwd = gait.ax * c + gait.ay * s;
      const left = gait.ax * s - gait.ay * c;
      const stiff = G / long;
      ahead.set(stiff, 1.7);
      side.set(stiff, 1.7);
      const a = clamp(ahead.step(clamp(-fwd / G, -0.7, 0.7) - 0.03 * gait.speed, dt), -0.9, 0.9);
      const b = clamp(side.step(clamp(-left / G, -0.6, 0.6) + clamp(gait.spin * 0.05, -0.3, 0.3), dt), -0.8, 0.8);
      const hand = this.rig.bone('handL');
      v1.setFromMatrixPosition(hand);
      // Its own z points up from where it hangs
      v2.set(-a, -b, 1).normalize();
      v3.set(1, 0, 0).addScaledVector(v2, -v2.x).normalize();
      group.matrix.makeBasis(v3, v1.clone().crossVectors(v2, v3), v2).setPosition(hand.elements[12], hand.elements[13], hand.elements[14]);
      group.matrixWorldNeedsUpdate = true;
      this.hang.group.visible = !apart;
    }
    if (this.drag && this.rig.has('hang')) {
      const bone = this.rig.bone('hang');
      const loosed = e.action === 'attack' && this.blow >= 1 && (attackOf(e).shape === 'whirl' || attackOf(e).shape === 'throw') && this.blow < 2.86;
      const k = this.cast.scale * this.grown;
      v1.setFromMatrixPosition(this.rig.bone('handL'));
      const hx = body.x + (v1.x * c + v1.y * s) * k;
      const hy = body.y + (v1.x * s - v1.y * c) * k;
      const long = 1.36;
      const high = Math.min(long * 0.999, Math.max(0.2, v1.z - 0.05));
      const out = Math.sqrt(long * long - high * high) * k;
      let [dx, dy] = [this.drag.x - hx, this.drag.y - hy];
      let far = Math.hypot(dx, dy);
      if (this.fresh || far < 1e-3 || far > 3) [dx, dy, far] = [-c * 0.7 - s * -0.7, -s * 0.7 + c * -0.7, 1];
      // It drags along the floor behind him, on as much chain as it has.
      this.drag.x = hx + (dx / far) * out;
      this.drag.y = hy + (dy / far) * out;
      const wx = (dx / far) * out / k;
      const wy = (dy / far) * out / k;
      v2.set(-(wx * c + wy * s), -(wx * s - wy * c), high).normalize();
      v3.set(0, 1, 0).addScaledVector(v2, -v2.y).normalize();
      bone.makeBasis(v3, m1.identity() && new THREE.Vector3().crossVectors(v2, v3), v2).setPosition(v1);
      if (loosed || apart) bone.scale(v3.setScalar(1e-4));
    }
  }

  private weave(e: Entity, t: number, seconds: number, dt: number, apart: boolean): void {
    if (!this.cloths.length) return;
    const { air, gait, shown } = this;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const ahead = gait.vx * c + gait.vy * s;
    const left = gait.vx * s - gait.vy * c;
    air.wind = clamp(this.gust.step(shown[AT.wind] + ahead * 0.045, dt), -0.25, 1.3);
    air.side = clamp(this.swish.step(-left * 0.09 + clamp(gait.spin, -8, 8) * 0.07, dt), -0.7, 0.7);
    air.flap = this.legs === 'walk' ? gait.phase + seconds * 0.4 : seconds * 0.35 + e.id;
    if (e.action === 'dead' && t > 2) return;
    for (const { mesh, shape, points } of this.cloths) {
      if (apart) {
        mesh.scale.z = Math.max(0.25, 1 - t);
        continue;
      }
      drape(shape, this.rig, air, points);
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }

  private stringBow(): void {
    const { line, arrow, tall, x } = this.bow!;
    const draw = clamp(this.shown[AT.draw], 0, 1);
    // The fingers of the right hand, as the bow sees them
    m1.copy(this.rig.bone('off')).invert();
    v1.set(0, 0, 0.05).applyMatrix4(this.rig.bone('handR')).applyMatrix4(m1);
    v2.set(x, 0, 0).lerp(v1, draw);
    const p = line.geometry.attributes.position as THREE.BufferAttribute;
    p.setXYZ(0, x, 0, tall);
    p.setXYZ(1, v2.x, v2.y, v2.z);
    p.setXYZ(2, x, 0, -tall);
    p.needsUpdate = true;
    arrow.visible = this.shown[AT.nock] > 0.5;
    if (!arrow.visible) return;
    v3.set(0.02, 0.022, 0.05).sub(v2).normalize(); // over the fist, where it can be seen
    const across = new THREE.Vector3(0, 0, 1).addScaledVector(v3, -v3.z).normalize();
    const up = new THREE.Vector3().crossVectors(v3, across);
    // Long enough for the head to stand clear of the bow at full draw.
    arrow.matrix.makeBasis(across, up, v3.multiplyScalar(1.15)).setPosition(v2);
    arrow.matrixWorldNeedsUpdate = true;
  }

  /** Holds one pose for a picture: no rules, no steps. */
  still(gear: Gear | null, seconds: number, facing: number): void {
    if (gear) this.carry(gear);
    this.legs = 'loose';
    this.loop('idle', seconds * 2.6);
    this.shown.set(this.want);
    this.rig.pose(this.shown);
    this.offTheFloor();
    this.yaw = facing;
    this.dangle({ action: 'idle' } as PlayerState, { x: 0, y: 0, yaw: facing }, 1 / 60, false);
    this.bones.forEach((b, i) => b.matrix.copy(this.rig.M[i]));
    for (const { mesh, shape, points } of this.cloths) {
      drape(shape, this.rig, { wind: 0, side: 0, flap: seconds * 0.35 }, points);
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    if (this.bow) this.stringBow();
    this.group.rotation.y = -facing;
    this.group.updateMatrixWorld(true);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.heroLook?.dispose();
    for (const m of this.metals) m.dispose();
    for (const c of this.cloths) c.mesh.geometry.dispose();
    this.bow?.line.geometry.dispose();
    this.skeleton.dispose();
  }
}

/** Quick at first and then slower, but arriving. */
function smoothOut(t: number): number {
  const k = clamp(t, 0, 1);
  return k * (1.35 - 0.35 * k);
}