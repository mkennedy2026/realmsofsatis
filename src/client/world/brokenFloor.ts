import * as THREE from 'three';
import { CollisionMap } from '../../sim/collision';
import type { Dungeon } from '../../sim/dungeon/types';
import { CREST } from '../../sim/ground';
import type { WorldState } from '../../sim/types';
import type { View } from './crowd';
import type { Specks } from './specks';

const CAPACITY = 2400;
const TURNS = 160;
const TAU = 2 * Math.PI;
const noise = (n: number) => { const f = Math.sin(n * 12.9898) * 43758.5453; return f - Math.floor(f); };

/** One reusable batch of irregular, three-dimensional flagstones, not a projected warning. */
export class BrokenFloor {
  private readonly map: CollisionMap;
  private readonly mesh: THREE.InstancedMesh;
  private readonly stone = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private openings = '';
  private readonly blocked = new Map<number, Float32Array>();
  private emit = 0;

  constructor(scene: THREE.Scene, dungeon: Dungeon) {
    this.map = new CollisionMap(dungeon);
    const chipped = new THREE.CylinderGeometry(0.46, 0.54, 1, 5, 1);
    const points = chipped.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
      points.setXYZ(i, x * (1 + 0.14 * Math.sin(z * 9)), y + 0.13 * Math.sin(x * 9 + z * 5), z);
    }
    chipped.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(chipped, new THREE.MeshStandardMaterial({ roughness: 0.97 }), CAPACITY);
    this.mesh.name = 'heaved flagstones';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
    this.blocked.clear();
  }

  update(state: WorldState, v: View, seconds: number, dt: number, specks: Pick<Specks, 'burst'>): void {
    const openings = `${state.opened}/${state.smashed}/${state.rooms.map(r => Number(r.locked)).join('')}`;
    if (openings !== this.openings) {
      const closed: number[] = [];
      const { barriers, width } = this.map.dungeon;
      for (const b of barriers) {
        if (b.kind === 'bars' ? (b.roomId === undefined || !state.rooms[b.roomId]?.locked) : state.opened.includes(b.id)) continue;
        for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.push(y * width + x);
      }
      this.map.setOpenings(closed, [], state.smashed);
      this.blocked.clear();
      this.openings = openings;
    }
    const live = new Set<number>();
    this.emit += dt;
    const puff = this.emit >= 0.065;
    if (puff) this.emit %= 0.065;
    let count = 0;
    const put = (x: number, y: number, height: number, wide: number, thick: number, deep: number, yaw: number, tilt: number, seed: number) => {
      if (count >= CAPACITY || x < v.x0 - 1 || x > v.x1 + 1 || y < v.y0 - 1 || y > v.y1 + 1 || !this.map.isOpen(Math.floor(x), Math.floor(y))) return;
      const { stone, tint, mesh } = this;
      stone.position.set(x, height, y);
      stone.rotation.set(tilt, yaw, tilt * 0.44, 'YXZ');
      stone.scale.set(wide, thick, deep);
      stone.updateMatrix();
      mesh.setMatrixAt(count, stone.matrix);
      const n = noise(seed);
      mesh.setColorAt(count++, tint.setRGB(0.18 + n * 0.24, 0.16 + n * 0.19, 0.13 + n * 0.15));
      if (puff && noise(seed + Math.floor(seconds * 15.38)) < 0.12) specks.burst('dust', 1, x, Math.max(0.08, height), y, yaw, 1.1);
    };
    for (const h of state.hazards) {
      if (h.kind === 'cinders') continue;
      const { x, y, r } = h;
      if (h.kind === 'shock') {
        if (x + r < v.x0 - 1 || x - r > v.x1 + 1 || y + r < v.y0 - 1 || y - r > v.y1 + 1) continue;
        live.add(h.id);
        let cuts = this.blocked.get(h.id);
        if (!cuts) {
          cuts = new Float32Array(TURNS);
          const far = r + h.grows * h.left + CREST + 0.3;
          for (let i = 0; i < TURNS; i++) {
            const a = i * TAU / TURNS;
            const cx = Math.cos(a), cy = Math.sin(a);
            let low = 0, high = far;
            for (let k = 0; k < 7; k++) {
              const d = (low + high) * 0.5;
              if (this.map.clearShot(x, y, x + cx * d, y + cy * d)) low = d; else high = d;
            }
            cuts[i] = low;
          }
          this.blocked.set(h.id, cuts);
        }
        const step = Math.max(1, Math.round(TURNS * 0.48 / (TAU * r || 1)));
        for (let i = 0; i < TURNS; i += step) {
          if (cuts[i] < r) continue;
          const a = i * TAU / TURNS, seed = h.id * 151 + i;
          const lift = (h.warn > 0 ? 0.32 : 1) * (0.23 + 0.27 * noise(seed + Math.floor(r * 4)));
          put(x + Math.cos(a) * r, y + Math.sin(a) * r, lift * 0.6, CREST * 2.23, lift, 0.44 + noise(seed) * 0.16, -a, 0.63 * (noise(seed + 1) - 0.5), seed);
        }
      } else if (h.kind === 'fissure') {
        const dx = h.toX - x, dy = h.toY - y, len = Math.hypot(dx, dy);
        const a = Math.atan2(dy, dx), cx = Math.cos(a), cy = Math.sin(a);
        const n = Math.ceil(len / 0.4);
        const fade = Math.min(1, h.left / 0.5);
        for (let i = 0; i <= n; i++) for (const side of [-1, 1]) {
          const seed = h.id * 113 + i * 2 + side;
          const s = (i + (noise(seed) - 0.5) * 0.5) / (n || 1);
          const edge = r * (0.79 + noise(seed + 1) * 0.3) * side;
          const shake = h.warn > 0 ? 0.085 + Math.sin(seconds * 43 + seed) * 0.056 : 0.12 + noise(seed + 3) * 0.14;
          put(x + s * dx - cy * edge, y + s * dy + cx * edge, (shake - 0.02) * fade, 0.33 + noise(seed + 1) * 0.22, shake * 2 * fade, r * 0.62, -a + 0.4 * noise(seed), side * 0.4, seed);
          if (h.warn <= 0 && puff && side > 0 && noise(seed + Math.floor(seconds * 15)) < 0.12 * fade) specks.burst('embers', 2, x + s * dx, 0.16, y + s * dy, undefined, r);
        }
      } else {
        const strength = 1 - Math.min(0.8, h.warn) / 0.8;
        for (let i = 0; i < 27; i++) {
          const seed = h.id * 89 + i, a = i * 2.39996, off = r * Math.sqrt((i + 0.5) / 27);
          const jump = (0.07 + strength * strength * 0.42) * (0.5 + 0.5 * Math.sin(seconds * 36 + i));
          put(x + Math.cos(a) * off, y + Math.sin(a) * off, jump, 0.29, 0.13, 0.25, a, Math.sin(seconds * 28 + i) * 0.4, seed);
        }
      }
    }
    for (const id of this.blocked.keys()) if (!live.has(id)) this.blocked.delete(id);
    this.mesh.count = count;
    if (count) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
