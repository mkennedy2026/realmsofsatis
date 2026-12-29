/** Flasks on the floor: squat bottles of dark glass, stopped with cork and bound with cord. */
import * as THREE from 'three';
import type { WorldState } from '../../sim/types';
import type { View } from './crowd';
import type { Marks } from './marks';

const TOSS = 0.4;
const spot = (r: number, h: number): THREE.Vector2 => new THREE.Vector2(r, h);

export class Phials {
  readonly group = new THREE.Group();
  private readonly shown = new Map<number, { mesh: THREE.Group; age: number }>();
  private readonly glass = new THREE.LatheGeometry([spot(0, 0), spot(0.085, 0), spot(0.115, 0.03), spot(0.125, 0.085), spot(0.105, 0.145), spot(0.055, 0.185), spot(0.036, 0.205), spot(0.036, 0.262), spot(0.05, 0.27), spot(0.05, 0.285), spot(0.03, 0.288)], 18);
  private readonly cork = new THREE.CylinderGeometry(0.031, 0.027, 0.06, 10);
  private readonly cord = new THREE.TorusGeometry(0.041, 0.009, 6, 14);
  private readonly red = new THREE.MeshStandardMaterial({ color: 0x5e1410, roughness: 0.16, metalness: 0, emissive: 0x3a0703, emissiveIntensity: 0.55 });
  private readonly bark = new THREE.MeshStandardMaterial({ color: 0x7a5c3a, roughness: 0.95 });
  private readonly hemp = new THREE.MeshStandardMaterial({ color: 0x8d7a55, roughness: 1 });

  private make(): THREE.Group {
    const one = new THREE.Group();
    const glass = new THREE.Mesh(this.glass, this.red);
    const cork = new THREE.Mesh(this.cork, this.bark);
    cork.position.y = 0.3;
    const cord = new THREE.Mesh(this.cord, this.hemp);
    cord.position.y = 0.212;
    cord.rotation.x = Math.PI / 2;
    one.add(glass, cork, cord);
    for (const m of [glass, cork]) m.castShadow = true;
    glass.receiveShadow = true;
    this.group.add(one);
    return one;
  }

  clear(): void {
    for (const { mesh } of this.shown.values()) mesh.removeFromParent();
    this.shown.clear();
  }

  update(state: WorldState, seconds: number, dt: number, v: View, marks: Marks, playerId: number): void {
    const visible = state.phials.filter((o) => o.for === undefined || o.for === playerId);
    const here = new Set(visible.map((o) => o.id));
    for (const [id, o] of this.shown) if (!here.has(id)) o.mesh.removeFromParent(), this.shown.delete(id);
    for (const o of visible) {
      let one = this.shown.get(o.id);
      if (!one) this.shown.set(o.id, (one = { mesh: this.make(), age: 0 }));
      one.age += dt;
      one.mesh.visible = o.x > v.x0 - 1 && o.x < v.x1 + 1 && o.y > v.y0 - 1 && o.y < v.y1 + 1;
      if (!one.mesh.visible) continue;
      // It jumps out, turning over once, and comes to rest a little askew.
      const t = Math.min(1, one.age / TOSS);
      one.mesh.position.set(o.x, Math.sin(t * Math.PI) * 0.5, o.y);
      one.mesh.rotation.set((1 - t) * 6.28 + 0.1, o.id * 2.4, 0.08);
      marks.shining(false).gleam(o.x, 0.01, o.y, 0.34, 0.34, [0, 0, 0], 0.5 * t, false);
      marks.shining(true).gleam(o.x, 0.016, o.y, 0.62, 0.62, [0.85, 0.2, 0.12], (0.3 + 0.1 * Math.sin(seconds * 2.4 + o.id)) * t, false);
    }
  }
}
