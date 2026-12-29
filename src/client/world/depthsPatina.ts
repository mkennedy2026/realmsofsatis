/** A single batch of feathered contact shadows. Kept below combat marks and shallow water. */
import * as THREE from 'three';

export class Contacts {
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float weight; varying float shade; varying vec2 offset;
      void main() {
        offset = uv; shade = weight;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying float shade; varying vec2 offset;
      void main() {
        float r = dot(offset,offset);
        gl_FragColor = vec4(0.009,0.008,0.016, shade * (1. - smoothstep(0.04, 1., r)));
      }`,
  }));
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly weight: number[] = [];
  private readonly indices: number[] = [];

  constructor() {
    this.mesh.name = 'contact';
    this.mesh.renderOrder = -1;
  }

  put(x: number, z: number, w: number, d: number, alpha: number) {
    const n = this.weight.length;
    this.pos.push(x - w, 0.007, z - d, x + w, 0.007, z - d, x - w, 0.007, z + d, x + w, 0.007, z + d);
    this.uv.push(-1, -1, 1, -1, -1, 1, 1, 1);
    this.weight.push(alpha, alpha, alpha, alpha);
    this.indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  }

  bake() {
    this.mesh.geometry.dispose();
    const g = this.mesh.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('weight', new THREE.Float32BufferAttribute(this.weight, 1));
    g.setIndex(this.indices.slice());
    this.pos.length = this.uv.length = this.weight.length = this.indices.length = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Striated rock dust and hairline mineral seams, warped in world space. No extra texture fetches
 * on the original keep; in the Depths use the floor's existing mipmapped photographic detail. */
export function mineralFloor(f: string) {
  return f.replace('#include <color_fragment>', `
    float grit = dot(diffuseColor.rgb, vec3(0.31, 0.59, 0.10));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grit), 0.87);
    #include <color_fragment>
    vec2 bed = vec2(0.84 * vAt.x + 0.54 * vAt.z, -0.54 * vAt.x + 0.84 * vAt.z);
    vec2 dust = texture2D(oreGrain, bed * 0.18).rg;
    float fleck = texture2D(oreGrain, bed * 0.59).r;
    float slow = sin(bed.x * 1.82 + 1.23 * sin(bed.y * 1.48)) + sin(bed.y * 2.38 + bed.x * 1.2);
    float seam = abs(slow + 3.4 * (dust.x - dust.y) + 0.67 * (fleck - 0.15));
    float bright = smoothstep(0.029, 0.205, fleck + dust.y * 0.52);
    bool geode = vColor.b > 1.8 * vColor.r;
    float vein = (1. - smoothstep(0.018,0.105,seam)) * bright;
    float mineral = (1. - smoothstep(0.05,0.69,seam)) * bright;
    vec3 metal = geode ? vec3(0.12,0.51,0.72) : vec3(0.59,0.25,0.075);
    diffuseColor.rgb *= 0.79 + 0.35 * bright + 0.85 * dust.y;
    diffuseColor.rgb += metal * (0.15 * mineral + 0.43 * vein);
    `).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += metal * (geode ? 0.24 : 0.042) * (vein + 0.26 * mineral);`)
    .replace('#include <common>', '#include <common>\nuniform sampler2D oreGrain;');
}