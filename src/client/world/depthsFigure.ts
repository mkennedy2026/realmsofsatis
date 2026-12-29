/** Baked nonhuman skeletons. Geometry is bone-local, like the upright cast, but joints form a tree. */
import * as THREE from 'three';
import { RISE_TIME, SINK_TIME } from '../../sim/ai';
import { attackOf, attackPhase, hidden } from '../../sim/combat';
import type { EnemyState, Entity } from '../../sim/types';
import { type Cast, clad } from './cast';
import { poseBeast } from './foundry';
import type { Where } from './figure';

const smooth = (x: number) => x * x * (3 - 2 * x);
const shadow = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export class DepthsFigure {
  readonly group = new THREE.Group();
  readonly steps = [];
  readonly tall: number;
  lift = 0;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly skeleton: THREE.Skeleton;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly heat = { value: 1 };
  private flash = 0;

  constructor(readonly cast: Cast, e: EnemyState) {
    const joints = cast.joints!;
    this.group.name = cast.name;
    const upright = new THREE.Group();
    upright.rotation.x = -Math.PI / 2;
    upright.scale.setScalar(cast.scale * (e.elite ? 1.13 : 1));
    this.group.add(upright);
    const bones = cast.bones.map(name => {
      const b = new THREE.Bone();
      b.name = name;
      const [parent, x, y, z] = joints[name];
      b.position.set(x, y, z);
      if (parent) {
        const [, px, py, pz] = joints[parent];
        b.position.sub(new THREE.Vector3(px, py, pz));
        this.bones[parent].add(b);
      } else upright.add(b);
      return this.bones[name] = b;
    });
    this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.material = clad(cast.skin, cast.env, { thin: { value: 0 }, aura: { value: new THREE.Color(0.012, 0.012, 0.016) }, heat: this.heat });
    const body = new THREE.SkinnedMesh(cast.body, this.material);
    const low = new THREE.SkinnedMesh(cast.low, shadow);
    for (const mesh of [body, low]) {
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.5), 1.7);
      upright.add(mesh);
    }
    body.receiveShadow = low.castShadow = true;
    this.tall = upright.scale.x * 1.01;
  }

  spot(name: string, x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4((this.bones[name] ?? this.bones.head).matrixWorld);
  }
  hit(_dir: number, hard = 1) { this.flash = hard; }

  update(e: Entity, pos: Where, seconds: number, dt: number, late = 0) {
    if (e.kind !== 'enemy') return;
    this.group.visible = !hidden(e);
    if (!this.group.visible) return;
    const t = Math.max(0, e.actionTime - late);
    const def = attackOf(e);
    const { phase, progress } = attackPhase(def, t);
    const attacking = e.action === 'attack';
    const wind = !attacking ? 0 : phase === 'windup' ? smooth(progress) : phase === 'active' ? 1 - smooth(progress) : 0;
    const strike = !attacking ? 0 : phase === 'windup' ? 0 : phase === 'active' ? smooth(progress) : 1 - smooth(progress);
    const fall = e.action === 'dead' ? smooth(Math.min(1, t / 0.68)) : 0;
    const hurt = e.action === 'stagger' ? Math.sin(Math.PI * Math.min(1, t / Math.max(e.staggerFor, 0.1))) : 0;
    const breathe = Math.sin(seconds * 3.5 + e.id) * (1 - fall);
    const stride = e.moving ? Math.sin(e.walked * 6.3) : 0;
    const rise = e.action === 'rise' ? 1 - Math.min(1, t / RISE_TIME) : e.action === 'sink' ? Math.min(1, t / SINK_TIME) : 0;
    this.lift = def.pounce && attacking && phase === 'active' ? Math.sin(Math.PI * progress) * 0.75 : 0;
    this.group.position.set(pos.x, this.lift - rise * this.tall - (pos.wet ? 0.12 : 0), pos.y);
    this.group.rotation.y = -e.facing;
    poseBeast(this.bones, this.cast.joints!.body[3], stride, breathe, wind, strike, hurt, fall, this.lift);
    this.heat.value = (1 + 0.12 * breathe + wind + strike) * (1 - fall);
    this.flash = Math.max(0, this.flash - dt * 7);
    this.material.emissive.setRGB(0.93, 0.45, 0.24).multiplyScalar(this.flash);
    this.group.updateMatrixWorld(true);
  }

  dispose() {
    this.group.removeFromParent();
    this.skeleton.dispose();
    this.material.dispose();
  }
}