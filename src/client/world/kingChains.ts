import * as THREE from 'three';
import { CHAINS } from '../../sim/kingSpecials';
import type { WorldState } from '../../sim/types';
import type { Shown } from './fixtures';

const STEP = 0.41;
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const axis = new THREE.Vector3(1, 0, 0);
const quarter = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI / 2);

export class KingChains {
  private readonly group = new THREE.Group();
  private readonly iron = new THREE.MeshStandardMaterial({ color: 0x9b6543, metalness: 0.45, roughness: 0.48, emissive: 0xe16727, emissiveIntensity: 0.24 });
  private readonly teeth = new THREE.MeshStandardMaterial({ color: 0xffc079, metalness: 0.32, roughness: 0.39, emissive: 0xf27934, emissiveIntensity: 0.48 });
  private readonly links: THREE.InstancedMesh;
  private readonly hooks: THREE.Group[] = [];

  constructor(parent: THREE.Group) {
    const oval = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
      const a = i * Math.PI / 6;
      return new THREE.Vector3(0.26 * Math.cos(a), 0.125 * Math.sin(a), 0);
    }), true);
    this.links = new THREE.InstancedMesh(new THREE.TubeGeometry(oval, 20, 0.075, 6, true), this.iron, 256);
    this.links.name = 'King Dong chain links';
    this.links.count = 0;
    this.links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.links.frustumCulled = false;
    this.group.add(this.links);
    parent.add(this.group);
  }

  private hook(i: number): THREE.Group {
    if (this.hooks[i]) return this.hooks[i];
    const model = new THREE.Group();
    model.name = 'King Dong chain hook';
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.16, 0.44, 8), this.iron);
    neck.rotation.z = Math.PI / 2;
    neck.position.x = -0.31;
    model.add(neck);
    const swivel = new THREE.Mesh(new THREE.DodecahedronGeometry(0.23, 0), this.teeth);
    swivel.scale.set(1.15, 0.76, 0.85);
    model.add(swivel);
    // Two broad, inward-facing teeth with a gap between them, legible even end-on.
    const up = new THREE.Vector3(0, 1, 0);
    for (const side of [-1, 1]) {
      const points = [[-0.21, 0.08], [-0.08, 0.27], [0.19, 0.36], [0.38, 0.27]].map(([x, z]) => new THREE.Vector3(x, 0, z * side));
      const curve = new THREE.CatmullRomCurve3(points);
      model.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.105, 6), this.iron));
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 6), this.teeth);
      const tip = points[3], way = new THREE.Vector3(0.42, -0.14, -0.88 * side).normalize();
      tooth.position.copy(tip).addScaledVector(way, 0.075);
      tooth.quaternion.setFromUnitVectors(up, way);
      model.add(tooth);
    }
    this.group.add(model);
    this.hooks.push(model);
    return model;
  }

  update(shown: readonly Shown[], state: WorldState): void {
    let n = 0, heads = 0;
    const hand = new THREE.Vector3(), end = new THREE.Vector3(), way = new THREE.Vector3(), point = new THREE.Vector3();
    const q = new THREE.Quaternion(), crossed = new THREE.Quaternion(), m = new THREE.Matrix4();
    const scale = new THREE.Vector3(1, 1, 1);
    for (const { e, x, y, figure } of shown) {
      if (e.kind !== 'enemy' || e.type !== 'kingdong' || e.action !== 'kingSpecial' || e.special?.kind !== 'chains' || e.special.phase === 'rest') continue;
      const { chains, phase } = e.special;
      const t = e.actionTime;
      // No floor markings: the king's own windup is the only warning.
      if (phase === 'warn') continue;
      for (const chain of chains ?? []) {
        const stretch = chain.caught ? 1 : chain.tried ? clamp01(1 - (t - chain.meet) / 0.23)
          : clamp01((t - CHAINS.windup) / Math.max(0.001, chain.meet - CHAINS.windup));
        if (stretch <= 0) continue;
        hand.set(x, 1.7, y);
        figure?.spot('handL', 0, 0, 0.05, hand);
        const target = chain.caught ? shown.find(actor => actor.e.id === chain.target) ?? state.players.find(p => p.id === chain.target) : undefined;
        end.set(target?.x ?? chain.x, chain.caught ? 1.04 : 1.28, target?.y ?? chain.y).lerp(hand, 1 - stretch);
        way.subVectors(end, hand);
        const long = way.length();
        if (long < 0.04) continue;
        q.setFromUnitVectors(axis, way.normalize());
        crossed.copy(q).multiply(quarter);
        const hook = this.hook(heads++);
        hook.visible = true;
        hook.position.copy(end);
        hook.quaternion.copy(q);
        hook.scale.setScalar(0.65 + 0.35 * Math.min(1, long));
        const links = Math.min(this.links.instanceMatrix.count - n, Math.ceil(Math.max(0, long - 0.32) / STEP));
        for (let i = 0; i < links; i++) {
          const k = ((i + 0.5) / links) * (1 - 0.32 / long);
          point.copy(hand).lerp(end, k);
          point.y += Math.sin(k * Math.PI) * (chain.caught ? -0.15 : 0.38);
          this.links.setMatrixAt(n++, m.compose(point, i % 2 ? crossed : q, scale));
        }
      }
    }
    for (let i = heads; i < this.hooks.length; i++) this.hooks[i].visible = false;
    this.links.count = n;
    if (n) this.links.instanceMatrix.needsUpdate = true;
  }


  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.links.dispose();
    this.iron.dispose();
    this.teeth.dispose();
  }
}