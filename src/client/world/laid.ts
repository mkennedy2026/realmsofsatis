/** What an archer leaves on the floor or sends down on it: snares, and a rain of arrows. */
import * as THREE from 'three';
import type { WorldState } from '../../sim/types';
import type { Arms } from './cast';
import type { Marks, Tone } from './marks';
import type { Specks } from './specks';

/** Arrows to each rain, how far up they are first seen, and how fast they come. */
const ARROWS = 16;
const HIGH = 7;
const FALLS = 0.22;
/** Seconds from one arrow of a kind landing to the next. */
const EVERY = 0.9;
const TEETH = 7;
const PALE: Tone = [0.8, 0.74, 0.62];

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const at = new THREE.Vector3();
/** A little longer than they are, or nobody would see them fall. */
const LONG = new THREE.Vector3(1.9, 1.9, 1.35);

/** Two jaws lying open round a plate, all teeth, with a peg to hold the chain. */
function jaws(iron: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const add = (shape: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0): void => {
    const mesh = new THREE.Mesh(shape, iron);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  const tooth = new THREE.ConeGeometry(0.018, 0.085, 4);
  for (const side of [1, -1]) {
    const jaw = new THREE.TorusGeometry(0.27, 0.016, 6, 18, Math.PI);
    jaw.rotateX(-Math.PI / 2);
    if (side < 0) jaw.rotateY(Math.PI);
    add(jaw, 0, 0.035, 0.012 * -side);
    for (let i = 0; i < TEETH; i++) {
      const a = ((i + 0.7) / (TEETH + 0.4)) * Math.PI * -side;
      add(tooth, Math.cos(a) * 0.27, 0.078, Math.sin(a) * 0.27, Math.sin(a) * 0.25, -Math.cos(a) * 0.25);
    }
  }
  add(new THREE.CylinderGeometry(0.085, 0.095, 0.02, 10), 0, 0.035, 0);
  add(new THREE.BoxGeometry(0.6, 0.016, 0.045), 0, 0.016, 0);
  for (const x of [-0.31, 0.31]) add(new THREE.BoxGeometry(0.05, 0.05, 0.075), x, 0.028, 0);
  return g;
}

export class Laid {
  readonly group = new THREE.Group();
  private readonly snares = new Map<number, THREE.Group>();
  private readonly model: THREE.Group;
  private readonly rains = new Map<number, THREE.InstancedMesh>();
  private readonly arrow: THREE.BufferGeometry;
  private readonly ash = new THREE.MeshStandardMaterial({ color: 0xb59a72, roughness: 0.8, emissive: 0x4a3c28, emissiveIntensity: 0.5 });

  constructor(arms: Arms, private readonly specks: Specks) {
    this.model = jaws(new THREE.MeshStandardMaterial({ color: 0x4a4540, roughness: 0.55, metalness: 0.75 }));
    this.arrow = arms.model.geometry('arrow');
  }

  clear(): void {
    for (const o of this.snares.values()) this.group.remove(o);
    for (const o of this.rains.values()) this.drop(o);
    this.snares.clear();
    this.rains.clear();
  }
  private drop(mesh: THREE.InstancedMesh): void {
    this.group.remove(mesh);
    mesh.dispose();
  }

  update(state: WorldState, seconds: number, dt: number, marks: Marks): void {
    const here = new Set<number>();
    for (const p of state.patches) {
      if (p.kind !== 'snare' && p.kind !== 'rain') continue;
      here.add(p.id);
      const age = p.total - p.left;
      if (p.kind === 'snare') {
        let o = this.snares.get(p.id);
        if (!o) {
          this.snares.set(p.id, (o = this.model.clone()));
          o.position.set(p.x, 0, p.y);
          o.rotation.y = p.id * 1.9;
          this.group.add(o);
        }
        // So that whoever set it can find it again.
        marks.shining(true).ring(p.x, p.y, p.r, 0.02, PALE, 0.2 + 0.06 * Math.sin(seconds * 2.2));
        continue;
      }
      let mesh = this.rains.get(p.id);
      if (!mesh) {
        this.rains.set(p.id, (mesh = new THREE.InstancedMesh(this.arrow, this.ash, ARROWS)));
        mesh.frustumCulled = false;
        this.group.add(mesh);
      }
      const fade = Math.max(0, Math.min(1, p.left / 0.35, age / 0.15));
      marks.shining(false).disc(p.x, p.y, p.r, [0, 0, 0], 0.28 * fade, 1, 0.2 * fade);
      marks.shining(true).ring(p.x, p.y, p.r, 0.025, PALE, 0.26 * fade);
      for (let i = 0; i < ARROWS; i++) {
        const t = age - (i / ARROWS) * EVERY;
        const turn = Math.floor(t / EVERY);
        const into = t - turn * EVERY;
        // Each comes down somewhere else the next time round.
        const a = i * 2.4 + turn * 1.7 + p.id;
        const far = Math.sqrt(((i * 7 + turn * 5) % ARROWS) / ARROWS + 0.03) * p.r * 0.94;
        const up = Math.max(0, 1 - into / FALLS) * HIGH;
        const landed = into >= FALLS;
        at.set(p.x + Math.cos(a) * far + up * 0.12, t < 0 || p.left < 0.02 ? -5 : up + 0.3, p.y + Math.sin(a) * far + up * 0.2);
        // An arrow is made lying along z.
        q.setFromAxisAngle(at.clone().set(1, 0.18 * Math.sin(a), 0).normalize(), -Math.PI / 2 - 0.16);
        mesh.setMatrixAt(i, m.compose(at, q, LONG));
        if (landed && into - dt < FALLS && t > 0 && dt > 0) this.specks.burst('dust', 1, at.x, 0.05, at.z, undefined, 1.4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [id, o] of this.snares) if (!here.has(id)) this.snares.delete(id), this.group.remove(o);
    for (const [id, o] of this.rains) if (!here.has(id)) this.rains.delete(id), this.drop(o);
  }
}
