/** One turned and riveted iron corona, instanced at the intersections of the stone ribs. */
import * as T from 'three';
import type { Flame } from './flames';
import { lit } from './shade';
import { BEAM_LOW, CEILING_HIGH } from '../camera/ceiling';

export interface Crown { x: number; z: number; scale: number }
const radius = 0.77, tau = 2 * Math.PI;
const waxTop = (i: number) => BEAM_LOW + 0.39 + 0.045 * Math.sin(i * 43);
const iron = [0.10, 0.068, 0.048], bronze = [0.39, 0.19, 0.054], wax = [0.92, 0.68, 0.35];

export function coronas(sites: Crown[], patina: T.Texture, candles: Flame[]): T.InstancedMesh {
  const at: number[] = [], tint: number[] = [], uv: number[] = [], index: number[] = [];
  // Sweep a radial profile, including its mouldings, around the vertical spindle.
  function turn(x: number, z: number, profile: number[][], count: number, colour: number[]) {
    for (let j = 0; j < profile.length; j++) {
      const [r, h] = profile[j];
      for (let i = 0; i <= count; i++) {
        const a = tau * i / count, k = at.length / 3;
        at.push(x + r * Math.cos(a), h, z + r * Math.sin(a));
        tint.push(...colour);
        uv.push(4 * i / count, h * 3);
        if (i && j) index.push(k - count - 2, k - 1, k, k, k - count - 1, k - count - 2);
      }
    }
  }
  const low = BEAM_LOW + 0.026;
  turn(0, 0, [[0.72, low + 0.13], [0.72, low], [0.82, low], [0.82, low + 0.13], [0.72, low + 0.13]], 40, iron);
  for (const h of [low, low + 0.12]) turn(0, 0, [[0.815, h - 0.014], [0.837, h], [0.815, h + 0.014]], 40, bronze);
  turn(0, 0, [[0, 5.46], [0.10, 5.51], [0.056, 5.6], [0.17, 5.65], [0.19, CEILING_HIGH]], 12, bronze);
  for (let i = 0; i < 8; i++) {
    const a = tau * i / 8, dx = Math.cos(a), dz = Math.sin(a);
    const x = radius * dx, z = radius * dz;
    turn(x, z, [[0.04, low + 0.12], [0.105, low + 0.18], [0.105, low + 0.20], [0, low + 0.18]], 10, bronze);
    turn(x, z, [[0.044, low + 0.18], [0.042, waxTop(i)], [0, waxTop(i) - 0.008]], 8, wax);
    if (i % 2) continue;
    // Alternating oval links. Last links disappear inside the central finial.
    const tangent = new T.Vector3(-dz, 0, dx), along = new T.Vector3(-x, 0.63, -z);
    const across = tangent.clone().cross(along).normalize();
    for (let j = 0; j <= 10; j++) {
      const side = tangent.clone().multiplyScalar(0.707).addScaledVector(across, j % 2 ? -0.707 : 0.707);
      const p = new T.Vector3(x, low + 0.1, z).addScaledVector(along, j / 10);
      for (let n = 0; n <= 8; n++) {
        const angle = tau * n / 8, k = at.length / 3;
        for (const offset of [-0.011, 0.011]) {
          const v = p.clone().addScaledVector(along, (0.074 + offset) * Math.cos(angle)).addScaledVector(side, (0.038 + offset) * Math.sin(angle));
          at.push(v.x, v.y, v.z);
          tint.push(...bronze);
          uv.push(n / 8, offset * 8);
        }
        if (n) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const skin = lit(new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.62, metalness: 0.48 }), {
    key: 'corona', uniforms: { patina: { value: patina } },
    vertex: s => s.replace('#include <common>', '#include <common>\nvarying vec2 vRust;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvRust = uv;'),
    fragment: s => s.replace('#include <common>', '#include <common>\nuniform sampler2D patina; varying vec2 vRust;')
      .replace('#include <emissivemap_fragment>', `
        float tarnish = clamp(texture2D(patina, vRust).r * 8., .2, 1.);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .57, .18) * (vColor.g > .4 ? 1.55 : .29 * tarnish);`),
  });
  const mesh = new T.InstancedMesh(g, skin, sites.length);
  mesh.frustumCulled = false;
  sites.forEach(({ x, z, scale }, n) => {
    for (let i = 0; i < 8; i++) {
      const a = tau * i / 8;
      candles.push({ x: x + radius * scale * Math.cos(a), z: z + radius * scale * Math.sin(a), y: waxTop(i) * scale, size: 0.205 * scale, seed: (i * 0.31 + n * 0.71) % 1, glow: 1.8 });
    }
  });
  return mesh;
}
