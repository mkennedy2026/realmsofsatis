import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Lava, MOST_POOLS, SPILL } from '../src/client/world/lava';

const pool = (id: number, x: number, left: number) => ({ id, x, y: 3, r: 0.95, left, total: 2.8 });
const uniforms = (l: Lava) => (l.mesh.material as THREE.ShaderMaterial).uniforms;

describe('the lava a hound leaves', () => {
  it('draws every pool as one surface, with room round it for the torn edge', () => {
    const lava = new Lava(new THREE.Scene());
    lava.update([pool(1, 2, 2.8), pool(2, 3.2, 1)], 0);
    expect(lava.mesh.visible).toBe(true);
    expect(uniforms(lava).count.value).toBe(2);
    expect(uniforms(lava).pools.value[1].toArray().slice(0, 3)).toEqual([3.2, 3, 0.95]);
    expect(lava.mesh.position.x - lava.mesh.scale.x).toBeCloseTo(2 - 0.95 * SPILL);
    expect(lava.mesh.position.x + lava.mesh.scale.x).toBeCloseTo(3.2 + 0.95 * SPILL);
  });
  it('cools with age, and is gone when nothing burns', () => {
    const lava = new Lava(new THREE.Scene());
    lava.update([pool(1, 2, 2.8), pool(2, 3, 0.2)], 0);
    const [fresh, old] = uniforms(lava).pools.value as THREE.Vector4[];
    expect(fresh.w).toBeLessThan(old.w);
    lava.update([], 1);
    expect(lava.mesh.visible).toBe(false);
  });
  it('never takes more pools than the shader holds', () => {
    const lava = new Lava(new THREE.Scene());
    lava.update(Array.from({ length: MOST_POOLS + 5 }, (_, i) => pool(i, i, 2)), 0);
    expect(uniforms(lava).count.value).toBe(MOST_POOLS);
  });
});
