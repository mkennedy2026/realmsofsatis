/** Bands of light that are there and gone: the way a blade went, lightning, and what trails behind a shot. */
import * as THREE from 'three';
import type { Tone } from './marks';

const MOST = 1600;
/** Seconds the way of a blade can be seen, and how many steps are drawn between two frames of it. */
const LASTS = 0.15;
const FINE = 3;

interface Sweep {
  a: THREE.Vector3[];
  b: THREE.Vector3[];
  age: number[];
  tone: Tone;
  bright: number;
}

const p0 = new THREE.Vector3();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const p3 = new THREE.Vector3();
/** On a smooth curve through four points, between the middle two. */
function curve(out: THREE.Vector3, list: THREE.Vector3[], i: number, t: number): THREE.Vector3 {
  const last = list.length - 1;
  const [a, b, c, d] = [list[Math.max(0, i - 1)], list[i], list[Math.min(last, i + 1)], list[Math.min(last, i + 2)]];
  const [t2, t3] = [t * t, t * t * t];
  for (const k of ['x', 'y', 'z'] as const) out[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
  return out;
}

export class Ribbons {
  private readonly pos = new Float32Array(MOST * 3);
  private readonly tint = new Float32Array(MOST * 3);
  private n = 0;
  private readonly shape = new THREE.BufferGeometry();
  private readonly mesh: THREE.Mesh;
  private readonly sweeps = new Map<number, Sweep>();
  private readonly eye = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const g = this.shape;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: 'attribute vec3 tint; varying vec3 c; void main() { c = tint; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: 'varying vec3 c; void main() { gl_FragColor = vec4( c, 0.0 ); }',
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    scene.add(this.mesh);
  }

  /** eye: from where it is looked at, so that a line can turn its broad side that way. */
  begin(eye: THREE.Vector3): void {
    this.n = 0;
    this.eye.copy(eye);
  }

  private vertex(p: THREE.Vector3, c: Tone, k: number): void {
    const o = this.n++ * 3;
    this.pos[o] = p.x;
    this.pos[o + 1] = p.y;
    this.pos[o + 2] = p.z;
    this.tint[o] = c[0] * k;
    this.tint[o + 1] = c[1] * k;
    this.tint[o + 2] = c[2] * k;
  }
  private quad(a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, c: Tone, i0: number, o0: number, i1: number, o1: number): void {
    if (this.n + 6 > MOST) return;
    this.vertex(a0, c, i0);
    this.vertex(b0, c, o0);
    this.vertex(a1, c, i1);
    this.vertex(b0, c, o0);
    this.vertex(b1, c, o1);
    this.vertex(a1, c, i1);
  }

  private readonly side = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  /** A straight band between two spots, as wide as given at either end. */
  line(from: THREE.Vector3, to: THREE.Vector3, wide0: number, wide1: number, c: Tone, k0: number, k1: number): void {
    this.along.copy(to).sub(from);
    this.side.copy(this.eye).sub(from).cross(this.along).normalize();
    // Bright down the middle, and nothing at the edges
    for (const s of [-1, 1]) {
      p0.copy(from).addScaledVector(this.side, (s * wide0) / 2);
      p1.copy(to).addScaledVector(this.side, (s * wide1) / 2);
      this.quad(from, p0, to, p1, c, k0, 0, k1, 0);
    }
  }

  /** The cutting part of someone's weapon is here now. */
  cut(id: number, a: THREE.Vector3, b: THREE.Vector3, tone: Tone, bright: number): void {
    let s = this.sweeps.get(id);
    if (!s) this.sweeps.set(id, (s = { a: [], b: [], age: [], tone, bright }));
    s.tone = tone;
    s.bright = bright;
    s.a.push(a.clone());
    s.b.push(b.clone());
    s.age.push(0);
  }

  /** Everything that has been noted down is a little older. Draws it. */
  update(dt: number): void {
    for (const [id, s] of this.sweeps) {
      for (let i = 0; i < s.age.length; i++) s.age[i] += dt;
      while (s.age.length && s.age[0] > LASTS) {
        s.age.shift();
        s.a.shift();
        s.b.shift();
      }
      if (!s.age.length) {
        this.sweeps.delete(id);
        continue;
      }
      const shine = (age: number) => Math.max(0, 1 - age / LASTS) ** 1.6 * s.bright;
      for (let i = 0; i < s.age.length - 1; i++) {
        for (let k = 0; k < FINE; k++) {
          const [t0, t1] = [k / FINE, (k + 1) / FINE];
          const [e0, e1] = [t0, t1].map((t) => shine(s.age[i] + (s.age[i + 1] - s.age[i]) * t));
          this.quad(curve(p0, s.a, i, t0), curve(p1, s.b, i, t0), curve(p2, s.a, i, t1), curve(p3, s.b, i, t1), s.tone, 0, e0, 0, e1);
        }
      }
    }
  }

  end(): void {
    this.shape.setDrawRange(0, this.n);
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const name of ['position', 'tint']) {
      const a = this.shape.attributes[name] as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 3);
      a.needsUpdate = true;
    }
  }

  clear(): void {
    this.sweeps.clear();
  }
}
