/** Everything small that flies about for a moment: blood, sparks, chips, dust, embers, fog, water, frost. */
import * as THREE from 'three';
import { PARTICLES, settings } from '../settings';
import { small } from './load';
import { type Tone, tone } from './marks';
import { FIELD_READ, shared } from './shade';

type Range = readonly [number, number];
interface Kind {
  /** Metres a second along the floor and up, and how far to either side of the way it is thrown. */
  speed: Range;
  up: Range;
  spread: number;
  /** Metres a second it gains downwards, each second; and how fast the air stops it. */
  fall: number;
  drag: number;
  life: Range;
  /** Metres across at first and at last, and how solid. */
  size: Range;
  alpha: Range;
  tones: Tone[];
  /** It is a light of its own, or it is smoke. */
  glow?: boolean;
  smoke?: boolean;
  /** How far it is drawn out along its way, in seconds. */
  drawn?: number;
  /** A sliver that turns as it flies; a wet thing that lies flat where it lands; a soft light with a white heart. */
  look?: 'sliver' | 'wet' | 'halo';
  /** Where it may start: so far to any side, and so far up or down. */
  about: Range;
}
const ALL = Math.PI;
const tones = (...hex: number[]) => hex.map(tone);

export const KINDS = {
  blood: { speed: [0.7, 3.4], up: [0.5, 2.6], spread: 0.6, fall: 9, drag: 0.6, life: [0.3, 0.75], size: [0.075, 0.035], alpha: [1, 1], tones: tones(0x5a0704, 0x7a0d06, 0x3f0302), drawn: 0.035, about: [0.05, 0.18] },
  sparks: { speed: [1.4, 5.5], up: [0.6, 3.8], spread: ALL, fall: 9, drag: 1, life: [0.14, 0.42], size: [0.03, 0.012], alpha: [1, 0.9], tones: tones(0xfff0c8, 0xffb65a, 0xffd28a), glow: true, drawn: 0.045, about: [0.02, 0.03] },
  chips: { speed: [0.9, 3.2], up: [0.9, 3.2], spread: 0.7, fall: 9.8, drag: 0.4, life: [0.45, 0.95], size: [0.055, 0.05], alpha: [1, 1], tones: tones(0xcdbf9e, 0x9f8f6f, 0xe0d4b6), drawn: 0.012, about: [0.08, 0.16] },
  stones: { speed: [0.5, 3.4], up: [0.8, 3.6], spread: ALL, fall: 9.8, drag: 0.3, life: [0.6, 1.2], size: [0.075, 0.07], alpha: [1, 1], tones: tones(0x8a8072, 0x6b6257, 0x9c917f), about: [0.25, 0.3] },
  splinters: { speed: [0.6, 3], up: [0.8, 3], spread: ALL, fall: 9.8, drag: 0.4, life: [0.5, 1.1], size: [0.04, 0.035], alpha: [1, 1], tones: tones(0x8a6238, 0x5e4024, 0xa67f50), drawn: 0.03, about: [0.2, 0.2] },
  dust: { speed: [0.15, 0.95], up: [0.05, 0.5], spread: ALL, fall: -0.1, drag: 2.2, life: [0.5, 1.2], size: [0.22, 0.75], alpha: [0.42, 0], tones: tones(0x8a7d6a, 0x6c6152), smoke: true, about: [0.12, 0.08] },
  motes: { speed: [0.05, 0.5], up: [0.35, 1.3], spread: ALL, fall: -0.3, drag: 0.8, life: [0.5, 1.2], size: [0.05, 0.012], alpha: [0.95, 0], tones: tones(0xffd98a, 0xe89a4a, 0xffe9b8), glow: true, about: [0.28, 0.35] },
  gloom: { speed: [0.1, 0.9], up: [0.2, 1.1], spread: ALL, fall: -0.2, drag: 1.2, life: [0.4, 1], size: [0.07, 0.015], alpha: [0.9, 0], tones: tones(0x8a4fd0, 0x54308a, 0xb48af0), glow: true, about: [0.3, 0.35] },
  embers: { speed: [0.05, 0.4], up: [0.5, 1.7], spread: ALL, fall: -0.5, drag: 0.7, life: [0.5, 1.5], size: [0.04, 0.01], alpha: [1, 0], tones: tones(0xffb060, 0xff7a2c, 0xffd48a), glow: true, about: [0.3, 0.2] },
  blaze: { speed: [0.3, 3.2], up: [0.3, 2.6], spread: ALL, fall: -1.4, drag: 3, life: [0.2, 0.6], size: [0.2, 0.05], alpha: [0.75, 0], tones: tones(0xffc070, 0xe8701c, 0xa83410), glow: true, smoke: true, about: [0.12, 0.12] },
  flare: { speed: [0.4, 2.2], up: [1.1, 2.9], spread: ALL, fall: -0.9, drag: 1.6, life: [0.34, 0.66], size: [0.4, 0.12], alpha: [1, 0], tones: tones(0xff9a30, 0xff6d19, 0xffb959), glow: true, smoke: true, drawn: 0.16, about: [0.26, 0.2] },
  soot: { speed: [0.2, 1.4], up: [0.5, 1.6], spread: ALL, fall: -0.5, drag: 1.8, life: [0.7, 1.7], size: [0.3, 1.1], alpha: [0.5, 0], tones: tones(0x1c1612, 0x2b221b), smoke: true, about: [0.2, 0.2] },
  frost: { speed: [2.6, 6], up: [0.1, 1.4], spread: ALL, fall: 3, drag: 1.6, life: [0.22, 0.5], size: [0.06, 0.02], alpha: [0.9, 0], tones: tones(0xc7e2f2, 0x8fb6cc, 0xf0fbff), glow: true, drawn: 0.03, about: [0.1, 0.1] },
  icechips: { speed: [1.4, 3.8], up: [-0.25, 1.5], spread: ALL, fall: 5.8, drag: 0.9, life: [0.32, 0.62], size: [0.17, 0.1], alpha: [0.9, 0], tones: tones(0xa4edff, 0x58c8f9, 0xe3faff), glow: true, look: 'sliver', about: [0.24, 0.23] },
  rime: { speed: [0.35, 1.3], up: [-0.4, 0.1], spread: ALL, fall: 0.16, drag: 2, life: [0.36, 0.78], size: [0.34, 0.85], alpha: [0.44, 0], tones: tones(0x6aaccd, 0xaddef0), glow: true, smoke: true, about: [0.26, 0.21] },
  water: { speed: [0.3, 1.5], up: [1.2, 3.8], spread: ALL, fall: 9.8, drag: 0.4, life: [0.4, 0.85], size: [0.055, 0.03], alpha: [0.85, 0.5], tones: tones(0xa9c6c8, 0x7a9ea2, 0xd8eaea), drawn: 0.025, about: [0.2, 0.03] },
  fog: { speed: [0.1, 0.9], up: [0, 0.4], spread: ALL, fall: 0, drag: 1.5, life: [0.7, 1.7], size: [0.5, 1.3], alpha: [0.4, 0], tones: tones(0x9fc6c6, 0xc2d6d6), smoke: true, about: [0.35, 0.6] },
  // What a blow throws, after the approved concept
  bone: { speed: [0.35, 1.8], up: [0.25, 1.8], spread: 0.9, fall: 5.1, drag: 0.4, life: [0.6, 1.1], size: [0.085, 0.085], alpha: [1, 1], tones: tones(0xe6dcc0, 0xc9bb98, 0xa8997a), look: 'sliver', about: [0.07, 0.12] },
  bigbone: { speed: [0.3, 1.05], up: [0.8, 1.9], spread: 0.9, fall: 5.1, drag: 0.4, life: [1.7, 1.9], size: [0.17, 0.17], alpha: [1, 1], tones: tones(0xddd1b2), look: 'sliver', about: [0.07, 0.12] },
  puff: { speed: [0.1, 0.6], up: [0, 0.4], spread: 0.9, fall: -0.1, drag: 2.5, life: [0.4, 0.9], size: [0.2, 0.55], alpha: [0.45, 0], tones: tones(0xaa9b82), smoke: true, about: [0.07, 0.12] },
  gore: { speed: [0.35, 2.7], up: [-0.1, 2], spread: 0.6, fall: 6.1, drag: 0.4, life: [0.5, 0.9], size: [0.058, 0.044], alpha: [1, 1], tones: tones(0x6e0906, 0x8c1009, 0x4a0403), look: 'wet', drawn: 0.03, about: [0.07, 0.12] },
  mist: { speed: [0.25, 1.05], up: [0, 0.7], spread: 0.5, fall: 0.25, drag: 3, life: [0.25, 0.5], size: [0.2, 0.55], alpha: [0.75, 0], tones: tones(0x690805), smoke: true, about: [0.07, 0.12] },
  splats: { speed: [0.25, 1.75], up: [0, 1.05], spread: 0.7, fall: 7, drag: 0.4, life: [2.2, 2.4], size: [0.16, 0.16], alpha: [1, 1], tones: tones(0x4a0403), look: 'wet', about: [0.07, 0.12] },
  steel: { speed: [0.7, 2.7], up: [-0.35, 1.9], spread: 1.3, fall: 5.6, drag: 0.4, life: [0.14, 0.45], size: [0.022, 0.014], alpha: [1, 0.9], tones: tones(0xfff3cf, 0xffc164, 0xff9a3a), glow: true, drawn: 0.035, about: [0.07, 0.12] },
  flash: { speed: [0, 0], up: [0, 0], spread: ALL, fall: 0, drag: 0, life: [0.11, 0.11], size: [0.4, 0.95], alpha: [0.8, 0], tones: tones(0xffc46e), glow: true, look: 'halo', about: [0, 0] },
  nova: { speed: [0, 0], up: [0, 0], spread: ALL, fall: 0, drag: 0, life: [0.22, 0.22], size: [0.7, 1.4], alpha: [0.95, 0], tones: tones(0x5aaaff), glow: true, look: 'halo', about: [0, 0] },
  arcane: { speed: [0.3, 1.8], up: [-0.6, 1.6], spread: ALL, fall: -0.7, drag: 2.2, life: [0.35, 0.8], size: [0.26, 0.13], alpha: [1, 0], tones: tones(0x5aaaff, 0xaadcff, 0x466eff), glow: true, look: 'halo', about: [0.07, 0.12] },
  shards: { speed: [0.6, 2.8], up: [0.6, 2.8], spread: 0.9, fall: 8, drag: 0.4, life: [0.45, 1], size: [0.1, 0.09], alpha: [1, 1], tones: tones(0x9fe8ff, 0xc9b4ff, 0x6fbfe0), glow: true, look: 'sliver', about: [0.08, 0.16] },
} satisfies Record<string, Kind>;
export type Speck = keyof typeof KINDS;
const NAMES = Object.keys(KINDS) as Speck[];
const LIST: Kind[] = NAMES.map((n) => KINDS[n]);

/** Room for the most that may ever be asked for. */
const ROOM = PARTICLES.ultra.most;
/** Never more than this at once: less on a phone. */
const most = (): number => Math.floor(PARTICLES[settings.particles].most * (small ? 420 / 900 : 1));
/** What is kept for each: place, way, time left and to begin with, kind, tone, and how large it is among its like, and how it lies. */
const KEPT = 15;
const LOOKS = { sliver: 2, wet: 3, halo: 4 } as const;

const V = /* glsl */ `
attribute vec4 at; attribute vec4 way; attribute vec4 tint; attribute vec3 kind;
varying vec2 vP; varying vec4 vTint; varying vec3 vKind; uniform vec3 night;
${FIELD_READ}
void main() {
  vP = position.xy; vKind = kind; vTint = tint;
  if ( kind.x < 0.5 ) {
    vec4 a, b; readField( at.xyz, a, b );
    vTint.rgb = tint.rgb * ( a.rgb + night * 1.6 + vec3( 0.10, 0.12, 0.15 ) * a.a ) * 0.3183;
  }
  float half_ = at.w * 0.5;
  // Slivers lie at their own angle, and they and what is wet lie flat once they are down
  bool sliver = kind.y > 1.5 && kind.y < 2.5, down = kind.y > 1.5 && kind.y < 3.5 && at.y < 0.021;
  if ( sliver || down ) {
    vec2 u = sliver ? vec2( cos( way.x ), sin( way.x ) ) : vec2( 1.0, 0.0 );
    vec2 flat_ = u * position.x * half_ * ( sliver ? 1.0 : 1.6 ) + vec2( -u.y, u.x ) * position.y * half_ * ( sliver ? 0.36 : 1.1 );
    vec4 p = viewMatrix * vec4( at.xyz, 1.0 );
    if ( down ) p = viewMatrix * vec4( at.x + flat_.x, 0.022, at.z + flat_.y, 1.0 ); else p.xy += flat_;
    gl_Position = projectionMatrix * p;
    return;
  }
  vec4 p = viewMatrix * vec4( at.xyz, 1.0 );
  vec3 w = ( viewMatrix * vec4( way.xyz * way.w, 0.0 ) ).xyz;
  float reach = length( w.xy );
  vec2 u = reach > 1e-4 ? w.xy / reach : vec2( 1.0, 0.0 );
  // A light is seen round whatever it goes off in, not buried inside it
  if ( kind.y > 3.5 ) { float near_ = 1.0 - 0.8 / length( p.xyz ); p.xyz *= near_; w *= near_; half_ *= near_; }
  p.xy += u * position.x * ( half_ + reach * 0.5 ) + vec2( -u.y, u.x ) * position.y * half_;
  gl_Position = projectionMatrix * p;
}`;
const F = /* glsl */ `
varying vec2 vP; varying vec4 vTint; varying vec3 vKind;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main() {
  float d = length( vP ), a = 1.0 - smoothstep( 0.55, 1.0, d );
  if ( vKind.y > 3.5 ) a = pow( max( 0.0, 1.0 - d ), 1.5 );
  else if ( vKind.y > 1.5 && vKind.y < 2.5 ) a = 1.0 - smoothstep( 0.8, 1.0, max( abs( vP.x ), abs( vP.y ) ) );
  else if ( vKind.y > 0.5 && vKind.y < 1.5 ) { float k = n( vP * 1.7 + vKind.z * 31.0 ) * 0.65 + n( vP * 4.1 - vKind.z * 17.0 ) * 0.35; a = ( 1.0 - smoothstep( 0.1, 1.0, d ) ) * smoothstep( 0.15, 0.75, k + 0.25 * ( 1.0 - d ) ); }
  a *= vTint.a; if ( a < 0.004 ) discard;
  vec3 c = vKind.x > 0.5 ? vTint.rgb : linearToOutputTexel( vec4( toneMapping( vTint.rgb ), 1.0 ) ).rgb;
  if ( vKind.y > 3.5 ) c = mix( c, vec3( 1.0 ), 1.0 - smoothstep( 0.0, 0.35, d ) );
  gl_FragColor = vec4( c * a, a * ( 1.0 - vKind.x ) );
}`;

const between = ([lo, hi]: Range): number => lo + Math.random() * (hi - lo);
/** What a surface of this colour, as it is seen, gives back of the light. */
const albedo = (v: number): number => v ** 2.2;

export class Specks {
  private readonly all = new Float32Array(ROOM * KEPT);
  private n = 0;
  private readonly at = new Float32Array(ROOM * 4);
  private readonly way = new Float32Array(ROOM * 4);
  private readonly tint = new Float32Array(ROOM * 4);
  private readonly kind = new Float32Array(ROOM * 3);
  private readonly shape = new THREE.InstancedBufferGeometry();
  private readonly mesh: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    const g = this.shape;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, data, k] of [
      ['at', this.at, 4],
      ['way', this.way, 4],
      ['tint', this.tint, 4],
      ['kind', this.kind, 3],
    ] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, k).setUsage(THREE.DynamicDrawUsage));
    const { fieldA, fieldB, fieldC, fieldSize, seconds, night } = shared;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: V, fragmentShader: F, uniforms: { fieldA, fieldB, fieldC, fieldSize, seconds, night },
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    scene.add(this.mesh);
  }

  /** How many of each kind are about. */
  tally(): Partial<Record<Speck, number>> {
    const out: Partial<Record<Speck, number>> = {};
    for (let i = 0; i < this.n; i++) out[NAMES[this.all[i * KEPT + 8]]] = (out[NAMES[this.all[i * KEPT + 8]]] ?? 0) + 1;
    return out;
  }

  /** Throws `count` of them from a spot. way: where to, if not all about; wide: how much wider than usual they start; hues: in place of its own. */
  burst(kind: Speck, count: number, x: number, h: number, y: number, way?: number, wide = 1, hues?: Tone[]): void {
    const cap = most();
    if (!cap) return;
    const i = NAMES.indexOf(kind);
    const k = LIST[i];
    if (small) count = Math.ceil(count * 0.6);
    for (let c = 0; c < count; c++) {
      while (this.n >= cap) this.remove(Math.floor(Math.random() * this.n));
      const o = this.n++ * KEPT;
      const a = way === undefined ? Math.random() * ALL * 2 : way + (Math.random() + Math.random() - 1) * k.spread;
      const v = between(k.speed);
      const off = Math.random() * ALL * 2;
      const out = Math.sqrt(Math.random()) * k.about[0] * wide;
      const of = hues ?? k.tones;
      const t = of[Math.floor(Math.random() * of.length)];
      const life = between(k.life);
      const { all } = this;
      all[o] = x + Math.cos(off) * out;
      all[o + 1] = Math.max(0.02, h + (Math.random() * 2 - 1) * k.about[1]);
      all[o + 2] = y + Math.sin(off) * out;
      all[o + 3] = Math.cos(a) * v;
      all[o + 4] = between(k.up);
      all[o + 5] = Math.sin(a) * v;
      all[o + 6] = all[o + 7] = life;
      all[o + 8] = i;
      for (let j = 0; j < 3; j++) all[o + 9 + j] = k.glow ? t[j] : albedo(t[j]);
      all[o + 12] = 0.7 + Math.random() * 0.6;
      all[o + 13] = Math.random();
      all[o + 14] = Math.random() * ALL * 2;
    }
  }

  private remove(i: number): void {
    this.n--;
    this.all.copyWithin(i * KEPT, this.n * KEPT, (this.n + 1) * KEPT);
  }

  update(dt: number): void {
    const { all, at, way, tint, kind } = this;
    for (let i = this.n - 1; i >= 0; i--) if ((all[i * KEPT + 6] -= dt) <= 0) this.remove(i);
    const cap = most();
    while (this.n > cap) this.remove(Math.floor(Math.random() * this.n));
    for (let i = 0; i < this.n; i++) {
      const o = i * KEPT;
      const k = LIST[all[o + 8]];
      const slow = Math.exp(-k.drag * dt);
      all[o + 3] *= slow;
      all[o + 5] *= slow;
      all[o + 4] = all[o + 4] * (k.fall > 5 ? 1 : slow) - k.fall * dt;
      all[o] += all[o + 3] * dt;
      all[o + 1] += all[o + 4] * dt;
      all[o + 2] += all[o + 5] * dt;
      if (all[o + 1] < 0.02) {
        // Down on the floor: one small bounce, and there it lies
        all[o + 1] = 0.02;
        all[o + 4] = all[o + 4] < -1.2 && k.fall > 5 ? -all[o + 4] * 0.22 : 0;
        all[o + 3] *= 0.45;
        all[o + 5] *= 0.45;
      }
      const t = 1 - all[o + 6] / all[o + 7];
      if (k.look === 'sliver' && all[o + 1] > 0.021) all[o + 14] += (all[o + 13] - 0.5) * 28 * dt;
      at[i * 4] = all[o];
      at[i * 4 + 1] = all[o + 1];
      at[i * 4 + 2] = all[o + 2];
      at[i * 4 + 3] = (k.size[0] + (k.size[1] - k.size[0]) * (k.smoke ? 1 - (1 - t) ** 2 : t)) * all[o + 12];
      way[i * 4] = k.look === 'sliver' ? all[o + 14] : all[o + 3];
      way[i * 4 + 1] = all[o + 4];
      way[i * 4 + 2] = all[o + 5];
      way[i * 4 + 3] = k.drawn ?? 0;
      tint[i * 4] = all[o + 9];
      tint[i * 4 + 1] = all[o + 10];
      tint[i * 4 + 2] = all[o + 11];
      // Smoke comes up out of nothing; the rest is gone in its last moment
      tint[i * 4 + 3] = (k.alpha[0] + (k.alpha[1] - k.alpha[0]) * t) * Math.min(1, k.smoke ? t * 9 : 1, (1 - t) * 6);
      kind[i * 3] = k.glow ? 1 : 0;
      kind[i * 3 + 1] = k.look ? LOOKS[k.look] : k.smoke ? 1 : 0;
      kind[i * 3 + 2] = all[o + 13];
    }
    this.shape.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of Object.values(this.shape.attributes) as THREE.InstancedBufferAttribute[]) {
      if (!a.isInstancedBufferAttribute) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  clear(): void {
    this.n = 0;
  }
}
