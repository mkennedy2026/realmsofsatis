/** Everything that burns: tongues of flame that turn to face you, and the glow about them. Only those near the eye are drawn. */
import * as THREE from 'three';
import type { View } from './crowd';

const FLAME_V = /* glsl */ `
attribute float seed; attribute vec3 hue; varying vec2 vUv; varying float vSeed; varying vec3 vHue;
void main() {
  vUv = uv; vSeed = seed; vHue = hue;
  vec4 at = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  vec2 size = vec2( instanceMatrix[0].x, instanceMatrix[1].y );
  vec3 right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] );
  vec3 up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), 0.45 ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( at.xyz + right * position.x * size.x + up * ( position.y + 0.5 ) * size.y, 1.0 );
}`;
const FLAME_F = /* glsl */ `
precision highp float; varying vec2 vUv; varying float vSeed; varying vec3 vHue; uniform float time;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main() {
  float t = time * 1.5 + vSeed * 17.0, y = vUv.y;
  vec2 p = vec2( vUv.x - 0.5, y );
  p.x += ( n( vec2( y * 2.6 - t * 1.6, vSeed * 9.0 ) ) - 0.5 ) * 0.42 * y + ( n( vec2( y * 7.0 - t * 3.1, vSeed * 5.0 + 3.0 ) ) - 0.5 ) * 0.16 * y;
  float turb = n( vec2( p.x * 7.0 + vSeed * 31.0, y * 3.4 - t * 2.3 ) ) * 0.65 + n( vec2( p.x * 15.0, y * 8.0 - t * 4.0 ) ) * 0.35;
  float wide = 0.24 * pow( max( 0.0, 1.0 - y ), 0.75 ) * smoothstep( -0.04, 0.16, y ) + 0.012;
  float body = 1.0 - smoothstep( wide * 0.35, wide, abs( p.x ) );
  float a = body * smoothstep( 0.04 + y * 0.78, 0.36 + y * 0.8, turb + 0.42 - y * 0.12 ) * ( 1.0 - smoothstep( 0.8, 1.0, y ) );
  float heat = clamp( a * 1.25 - y * 0.55, 0.0, 1.0 );
  vec3 c = mix( vec3( 0.75, 0.10, 0.01 ), vec3( 1.0, 0.46, 0.08 ), smoothstep( 0.05, 0.5, heat ) );
  c = mix( c, vec3( 1.0, 0.86, 0.52 ), smoothstep( 0.45, 0.95, heat ) );
  // another colour altogether for fires that are not of this world
  float grey = dot( c, vec3( 0.4, 0.5, 0.1 ) );
  c = mix( vHue * grey * 1.7, c, step( 0.999, min( vHue.r, min( vHue.g, vHue.b ) ) ) );
  gl_FragColor = vec4( c * a * 1.15, a );
}`;
const GLOW_V = /* glsl */ `
attribute vec4 hue; varying vec2 vUv; varying vec4 vHue;
void main() {
  vUv = uv - 0.5; vHue = hue;
  vec4 at = viewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  at.xy += position.xy * vec2( instanceMatrix[0].x, instanceMatrix[1].y );
  gl_Position = projectionMatrix * at;
}`;
const GLOW_F = /* glsl */ `
varying vec2 vUv; varying vec4 vHue;
void main() { float d = length( vUv ) * 2.0; float a = pow( max( 0.0, 1.0 - d ), 2.4 ) * 0.42 + pow( max( 0.0, 1.0 - d * 2.6 ), 2.0 ) * 0.34; gl_FragColor = vec4( vHue.rgb * a * vHue.a, 1.0 ); }`;

export interface Flame {
  x: number;
  y: number;
  z: number;
  /** Metres tall; the glow is four times as wide. */
  size: number;
  seed: number;
  /** Left out: the colour of fire. */
  hue?: [number, number, number];
  /** Left out: a plain fire's. */
  glow?: number;
}
const FIRE: [number, number, number] = [1, 0.52, 0.2];
const MOST = 160;

/** 0 to 1 and back, the way a flame wavers. */
export const flicker = (seconds: number, phase: number): number => 0.5 * Math.sin(seconds * 9.1 + phase) + 0.3 * Math.sin(seconds * 17.3 + phase * 2.1) + 0.2 * Math.sin(seconds * 31.7 + phase * 0.7);

export class Flames {
  private readonly flames: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly glows: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly m = new THREE.Matrix4();

  constructor(scene: THREE.Object3D) {
    const add = { transparent: true, depthWrite: false, toneMapped: false } as const;
    const quad = () => new THREE.PlaneGeometry(1, 1);
    const f = quad();
    f.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1));
    f.setAttribute('hue', new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3));
    this.flames = new THREE.InstancedMesh(f, new THREE.ShaderMaterial({ vertexShader: FLAME_V, fragmentShader: FLAME_F, uniforms: { time: { value: 0 } }, ...add, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), MOST);
    const g = quad();
    g.setAttribute('hue', new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4));
    this.glows = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: GLOW_V, fragmentShader: GLOW_F, ...add, blending: THREE.AdditiveBlending }), MOST);
    for (const m of [this.flames, this.glows]) {
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
    this.flames.renderOrder = 6;
    this.glows.renderOrder = 7;
  }

  /** flames: all there are; glows without a flame have size 0 and a width of their own in `glow`. */
  update(all: Iterable<Flame>, view: View, seconds: number): void {
    let n = 0;
    let k = 0;
    const seed = this.flames.geometry.attributes.seed as THREE.InstancedBufferAttribute;
    const hue = this.flames.geometry.attributes.hue as THREE.InstancedBufferAttribute;
    const shine = this.glows.geometry.attributes.hue as THREE.InstancedBufferAttribute;
    for (const f of all) {
      if (f.x < view.x0 || f.x > view.x1 || f.z < view.y0 || f.z > view.y1) continue;
      const w = flicker(seconds, f.seed * 40);
      if (f.size > 0 && n < MOST) {
        this.flames.setMatrixAt(n, this.m.makeScale(f.size * 0.95 * (1 + w * 0.05), f.size * (1 + w * 0.12), 1).setPosition(f.x, f.y, f.z));
        seed.setX(n, f.seed);
        hue.setXYZ(n, ...(f.hue ?? ([1, 1, 1] as const)));
        n++;
      }
      if (k < MOST) {
        const wide = f.size > 0 ? f.size * 4.4 : (f.glow ?? 1);
        this.glows.setMatrixAt(k, this.m.makeScale(wide, wide, 1).setPosition(f.x, f.y + f.size * 0.35, f.z));
        const [r, g, b] = f.hue ?? FIRE;
        shine.setXYZW(k, r, g, b, (f.size > 0 ? (f.glow ?? 1) : 1) * (0.86 + 0.14 * w));
        k++;
      }
    }
    this.flames.count = n;
    this.glows.count = k;
    this.flames.material.uniforms.time.value = seconds;
    for (const a of [this.flames.instanceMatrix, seed, hue, this.glows.instanceMatrix, shine]) a.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.flames, this.glows]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}
