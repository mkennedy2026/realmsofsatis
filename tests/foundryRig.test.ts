import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { type Part, unpack } from '../src/client/world/load';
import { type ClothShape, type Raw, Rig, type RigShape, drape, toPose } from '../src/client/world/rig';

const read = (name: string) => JSON.parse(readFileSync(`public/assets/${name}.json`, 'utf8')) as { bones: string[]; rig: RigShape & { door?: number[] }; base: Raw; clips: Record<string, Raw[]>; cloth: ClothShape[]; door?: number[] };
const axis = (m: THREE.Matrix4, k: number) => new THREE.Vector3().setFromMatrixColumn(m, k);
const place = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);

function posed(name: string, clip: string, i: number) {
  const d = read(name);
  const rig = new Rig(d.bones, d.rig);
  rig.pose(toPose(d.clips[clip][i], d.base));
  return { rig, d };
}

it('closes both fists on the haft of the maul through the whole of a two-handed blow, and only the right one at rest', () => {
  for (let i = 1; i < 7; i++) {
    const { rig } = posed('furnaceguard', 'attack1', i);
    const haft = axis(rig.bone('weapon'), 2);
    for (const fist of ['fistL', 'fistR']) {
      const m = rig.bone(fist);
      expect(axis(m, 2).dot(haft)).toBeCloseTo(1, 4);
      // The haft runs through the palm, not beside it.
      const off = place(m).sub(place(rig.bone('weapon')));
      expect(off.addScaledVector(haft, -off.dot(haft)).length()).toBeLessThan(0.06);
      expect(m.determinant()).toBeCloseTo(1, 4);
    }
  }
  const { rig } = posed('furnaceguard', 'idle', 0);
  expect(axis(rig.bone('fistR'), 2).dot(axis(rig.bone('weapon'), 2))).toBeCloseTo(1, 4);
  expect(place(rig.bone('fistL')).distanceTo(place(rig.bone('handL')))).toBeCloseTo(0, 5);
});

it.each(['body', 'low'])('King Dong wears each gauntlet on its anatomical hand (%s mesh)', (part) => {
  const d = JSON.parse(readFileSync('public/assets/kingdong.json', 'utf8')) as { bones: string[]; parts: Record<string, Part>; data: string };
  const g = unpack(Uint8Array.from(atob(d.data), c => c.charCodeAt(0)).buffer, d.parts[part]);
  const { position, skinIndex } = g.attributes;
  for (const [side, dorsalSign] of [['R', -1], ['L', 1]] as const) {
    const bone = d.bones.indexOf(`fist${side}`);
    const depth: number[] = [];
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== bone) continue;
      // A mid-palm cross-section behind the fingers and below the thumb isolates the raised back plate.
      if (position.getX(i) > -0.12 && position.getX(i) < -0.04 && Math.abs(position.getZ(i)) < 0.027) depth.push(position.getY(i));
    }
    expect(depth.length, `fist${side} has a palm`).toBeGreaterThan(0);
    // Wrist -> fingers is +X and thumb is +Z. In a right-handed handshake the back faces -Y; the left is its mirror.
    expect(dorsalSign * (Math.max(...depth) + Math.min(...depth)), `fist${side} back plate faces away from its palm`).toBeGreaterThan(0.01);
  }
});

it('swings the furnace door outwards on its own hinge and leaves everything else where it was', () => {
  const { rig, d } = posed('furnaceguard', 'idle', 0);
  const chest = rig.bone('chest').clone().invert();
  const latch = () => new THREE.Vector3(0, -2 * d.rig.door![1], 0).applyMatrix4(rig.bone('door')).applyMatrix4(chest);
  const shut = latch();
  expect(shut.x).toBeCloseTo(d.rig.door![0]);
  const head = rig.bone('head').clone();
  rig.door = 110;
  rig.pose(toPose(d.clips.idle[0], d.base));
  expect(latch().x).toBeGreaterThan(shut.x + 0.2);
  expect(rig.bone('head').elements).toEqual(head.elements);
});

it('hangs the aprons clear of both legs in every pose, front before and back behind', () => {
  for (const [name, clips] of [['furnaceguard', ['idle', 'walk', 'attack1', 'trick', 'hurt']]] as const) {
    for (const clip of clips) {
      for (let i = 0; i < read(name).clips[clip].length; i++) {
        const { rig, d } = posed(name, clip, i);
        const inv = rig.bone('pelvis').clone().invert();
        const knees = ['kneeL', 'kneeR'].map((k) => place(rig.bone(k)).applyMatrix4(inv));
        for (const shape of d.cloth) {
          const points = new Float32Array((shape.nu + 1) * (shape.nv + 1) * 3);
          drape(shape, rig, { wind: 0, side: 0, flap: 0 }, points);
          expect(points.every(Number.isFinite)).toBe(true);
          for (const k of knees) {
            for (let o = 0; o < points.length; o += 3) {
              if (Math.abs(points[o + 1] - k.y) > 0.05 || Math.abs(points[o + 2] - k.z) > 0.05) continue;
              expect((points[o] - k.x) * shape.side!).toBeGreaterThan(0.08);
            }
          }
        }
      }
    }
  }
});
