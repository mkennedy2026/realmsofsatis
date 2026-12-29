/** The unwalkable chasm, not the timed lavaflow hazard. Two draws, no simulation or CPU particle updates. */
import * as THREE from 'three';
import { type Dungeon, type Room, Tile } from '../../sim/dungeon/types';
import { small } from './load';
import { shared } from './shade';

const noise = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noiseAt(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + 1.), f.x), f.y);
  }
`;
const cooling = /* glsl */ `
  varying vec2 at; varying float heat; uniform float clock;
  ${noise}
  void main() {
    vec2 p = at * vec2(0.76, 1.17) - vec2(clock * 0.21, clock * 0.085);
    p += vec2(noiseAt(p * 1.5 + clock * 0.13), noiseAt(p.yx * 1.6 - clock * 0.11)) * 0.55;
    float vein = noiseAt(p) * 0.55 + noiseAt(p * 2.85) * 0.26 + noiseAt(p * 7.) * 0.14 + noiseAt(p * 16.) * 0.05;
    float fissure = abs(vein - 0.49);
    vec3 hot = mix(vec3(0.027,0.004,0.009), vec3(1.8,0.048,0.003), 1. - smoothstep(0.045, 0.17, fissure));
    hot += vec3(3.9,0.87,0.027) * (1. - smoothstep(0.,0.046,fissure));
    float fade = smoothstep(0.06, 0.86, heat + (vein - 0.5) * 0.34);
    gl_FragColor = vec4(hot * fade * fade * 0.52 + vec3(0.11,0.013,0.017) * fade, fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const rise = /* glsl */ `
  uniform float clock; varying float opacity;
  void main() {
    float phase = fract(dot(position.xz, vec2(0.733,0.59)));
    float age = fract(clock * (0.25 + phase * 0.22) + phase * 43.1);
    vec3 p = position + vec3(0.36 * sin(age * 6. + phase * 17.) + age * 0.47, age * 2.6, 0.24 * cos(age * 4.1 + phase * 26.));
    vec4 view = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp((48. + 70. * phase) / max(1., -view.z), 1., 7.);
    opacity = sin(age * 3.14159);
  }`;

/** Cold mineral mist and distant submerged spires. A real plane beneath the cliffs gives parallax
 * at the edge of the map. The detail is entirely independent of the unrevealed layout. */
function abyss(d: Dungeon) {
  const sheet = new THREE.PlaneGeometry(d.width + 96, d.height + 96).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    uniforms: { clock: shared.seconds },
    vertexShader: `varying vec2 at; void main() {
      at = (modelMatrix * vec4(position,1.)).xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 at; uniform float clock;
      ${noise}
      void main() {
        vec2 p = at * vec2(0.22, 0.14);
        float mist = noiseAt(p + clock * 0.011) + noiseAt(p * 2.7 - clock * 0.016) * 0.48;
        float ridge = abs(noiseAt(p * 1.5 + mist * 0.23) - 0.45);
        float depth = smoothstep(0.03, 0.47, ridge + noiseAt(p * 6.) * 0.13);
        vec3 fog = mix(vec3(0.004,0.006,0.016), vec3(0.021,0.062,0.094), mist * 0.63);
        gl_FragColor = vec4(fog * (0.98 - 0.72 * depth), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const base = new THREE.Mesh(sheet, m);
  base.position.set(d.width / 2, -6.8, d.height / 2);
  base.name = 'abyss';
  return base;
}

export class Heat {
  readonly group = new THREE.Group();
  readonly warmth = { value: null as THREE.DataTexture | null };
  private base?: ReturnType<typeof abyss>;
  private lava?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private embers?: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  build(d: Dungeon, rooms: Room[], vents: number[]) {
    this.clear();
    this.base = abyss(d);
    this.group.add(this.base);
    const { width, height } = d;
    const stride = width + 1;
    // Values at corners, shared between cells. Fade into darkness away from the foundries.
    const heat = new Float32Array(stride * (height + 1));
    for (const r of rooms) {
      for (let y = Math.max(0, r.y0 - 7); y <= Math.min(height, r.y1 + 8); y++) {
        for (let x = Math.max(0, r.x0 - 7); x <= Math.min(width, r.x1 + 8); x++) {
          const dist = Math.hypot(Math.max(0, x - r.x1 - 1, r.x0 - x), Math.max(0, y - r.y1 - 1, r.y0 - y));
          heat[y * stride + x] = Math.max(heat[y * stride + x], Math.min(1, (7 - dist) * 0.22));
        }
      }
    }
    const radiation = new THREE.DataTexture(Uint8Array.from(heat, v => Math.round(v * 255)), stride, height + 1, THREE.RedFormat);
    radiation.needsUpdate = true;
    this.warmth.value = radiation;
    if (!rooms.length) return;
    const pos: number[] = [], indices: number[] = [], intensity: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (d.tiles[y * width + x] !== Tile.Void) continue;
        const i = y * stride + x;
        if (!(heat[i] || heat[i + 1] || heat[i + stride] || heat[i + stride + 1])) continue;
        const n = intensity.length;
        pos.push(x, -0.72, y, x + 1, -0.72, y, x, -0.72, y + 1, x + 1, -0.72, y + 1);
        intensity.push(heat[i], heat[i + 1], heat[i + stride], heat[i + stride + 1]);
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        if (heat[i] > 0.58 && (x + y) % (small ? 3 : 2) === 0) vents.push(x + 0.5, -0.48, y + 0.5);
      }
    }
    const uniforms = { clock: shared.seconds };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('temperature', new THREE.Float32BufferAttribute(intensity, 1));
    g.setIndex(indices);
    this.lava = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms, fragmentShader: cooling, transparent: true, depthWrite: false,
      vertexShader: `attribute float temperature; varying float heat; varying vec2 at;
        void main() { at = position.xz; heat = temperature; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    }));
    this.lava.name = 'lava';
    this.group.add(this.lava);
    const sparks = new THREE.BufferGeometry();
    sparks.setAttribute('position', new THREE.Float32BufferAttribute(vents, 3));
    this.embers = new THREE.Points(sparks, new THREE.ShaderMaterial({
      uniforms, vertexShader: rise, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      fragmentShader: `varying float opacity;
        void main() {
          float k = max(0., 1. - length(gl_PointCoord - 0.5) * 2.);
          gl_FragColor = vec4(1., 0.36 + k * 0.43, 0.13, opacity * k * k);
        }`,
    }));
    this.embers.name = 'embers';
    this.group.add(this.embers);
  }

  clear() {
    for (const mesh of [this.base, this.lava, this.embers]) {
      mesh?.geometry.dispose();
      mesh?.material.dispose();
      mesh?.removeFromParent();
    }
    this.warmth.value?.dispose();
    this.warmth.value = null;
    this.base = this.lava = this.embers = undefined;
  }
}