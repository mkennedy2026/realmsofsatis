/**
 * Flat shapes drawn on the floor or turned to face you: warnings, rings, patches of fire and ice, signs in chalk, and the health of a foe.
 * They are put down afresh every frame, and drawn in one go.
 */
import * as THREE from 'three';
import { SIGNS } from '../signs';

const MOST = 320;
/** Signs to a row of their picture, and how large each is. */
const ROW = 4;
const CELL = 128;

const V = /* glsl */ `
attribute vec4 at; attribute vec4 size; attribute vec4 tint; attribute vec4 more; attribute float glow;
varying vec2 vP; varying vec2 vSize; varying vec4 vTint; varying vec4 vMore; varying float vKind; varying float vGlow;
void main() {
  vP = position.xy; vSize = size.xy; vTint = tint; vMore = more; vKind = size.z; vGlow = glow;
  vec3 w; vec2 q = position.xy * size.xy;
  if ( size.z > 12.5 && size.z < 13.5 ) q *= clamp( -( viewMatrix * vec4( at.xyz, 1.0 ) ).z / 5.0, 0.0, 1.0 ); // a foe's health, never larger than from 5 m
  if ( size.w > 1.5 ) { // ribbon in a vertical plane along a world-space ray
    w = at.xyz + vec3( q.x * cos( at.w ), q.y, q.x * sin( at.w ) );
  } else if ( size.w > 0.5 ) {
    vec3 right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), up = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
    float c = cos( at.w ), s = sin( at.w );
    w = at.xyz + right * ( q.x * c - q.y * s ) - up * ( q.x * s + q.y * c );
  } else {
    float c = cos( at.w ), s = sin( at.w );
    w = vec3( at.x + q.x * c - q.y * s, at.y, at.z + q.x * s + q.y * c );
  }
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
}`;

const F = /* glsl */ `
varying vec2 vP; varying vec2 vSize; varying vec4 vTint; varying vec4 vMore; varying float vKind; varying float vGlow;
uniform float seconds; uniform sampler2D signs;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
/** 1 on a line of the given half width, in metres. */
float line( float off, float wide ) { float w = fwidth( off ) + 1e-5; return 1.0 - smoothstep( wide, wide + w, abs( off ) ); }
float within( float off ) { float w = fwidth( off ) + 1e-5; return 1.0 - smoothstep( -w, 0.0, off ); }
void main() {
  vec2 m = vP * vSize; float d = length( vP ), r = vSize.x, far = d * r, a = 0.0; vec3 c = vTint.rgb;
  int kind = int( vKind + 0.5 );
  if ( kind == 0 ) { // a disc that fills from the middle, with a rim
    a = within( far - r ) * ( 0.42 + 0.58 * within( far - r * vMore.x ) * step( 0.001, vMore.x ) ) * vMore.y;
    a = max( a, line( far - r + vMore.w, vMore.w ) * vMore.z );
  } else if ( kind == 1 ) { // a ring, with something of a wash inside it
    a = max( line( far - r + vMore.x, vMore.x ), within( far - r ) * vMore.y );
  } else if ( kind == 2 ) { // the slice a blade will sweep
    float turn = abs( atan( vP.y, vP.x ) ), edge = ( turn - vMore.x ) * far;
    if ( vMore.x > 3.1 ) edge = -1.0;
    float in_ = within( far - r ) * within( edge ) * smoothstep( 0.25, 0.7, far );
    a = in_ * ( 0.35 + 0.65 * within( far - r * vMore.y ) ) * 0.42;
    float rim = in_ * max( line( far - r + 0.025, 0.025 ), 0.35 * line( edge + 0.012, 0.012 ) );
    c = mix( c, vMore.w > 0.5 ? vec3( 0.95, 0.875, 0.69 ) : c * 1.25, rim ); a = max( a, rim * ( 0.4 + 0.6 * vMore.z ) );
  } else if ( kind == 3 ) { // a lane that fills along its length
    vec2 e = vSize - abs( m ); float in_ = within( -min( e.x, e.y ) );
    a = in_ * ( 0.35 + 0.65 * step( vP.x * 0.5 + 0.5, vMore.x ) ) * 0.42;
    float rim = in_ * line( min( e.x, e.y ) - 0.02, 0.02 );
    c = mix( c, vMore.y > 0.5 ? vec3( 0.95, 0.875, 0.69 ) : c * 1.25, rim ); a = max( a, rim * ( 0.4 + 0.6 * vMore.x ) );
  } else if ( kind == 4 ) { // a line that thins out with distance
    a = line( m.y, vSize.y * 0.5 ) * ( 1.0 - 0.75 * ( vP.x * 0.5 + 0.5 ) );
  } else if ( kind == 5 ) { // ice
    float rough = r * ( 0.9 + 0.1 * n( vec2( atan( vP.y, vP.x ) * 4.0, vMore.y ) ) ), in_ = within( far - rough );
    vec2 q = m * 2.6 + vMore.y; float near_ = 9.0, next = 9.0;
    for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 g = floor( q ) + vec2( i, j ); float s = distance( q, g + vec2( h( g ), h( g + 7.3 ) ) ); if ( s < near_ ) { next = near_; near_ = s; } else next = min( next, s ); }
    float crack = 1.0 - smoothstep( 0.0, 0.07, next - near_ );
    a = in_ * ( 0.30 + 0.16 * n( m * 5.0 ) + 0.5 * crack + 0.4 * smoothstep( rough - 0.12, rough, far ) );
    c = mix( c, vec3( 0.92, 0.97, 1.0 ), crack );
  } else if ( kind == 6 ) { // blessed ground
    float pulse = 0.5 + 0.5 * sin( seconds * 3.0 + vMore.y ), q = min( abs( m.x + m.y ), abs( m.x - m.y ) ) * 0.7071;
    a = within( far - r ) * ( 0.12 + 0.08 * pulse ) + 0.75 * line( far - r * 0.965, 0.028 ) + 0.45 * line( far - r * 0.8, 0.014 ) + 0.4 * line( q, 0.012 ) * within( far - r * 0.8 );
  } else if ( kind == 7 ) { // ground that burns: char, and embers in its cracks
    float t = seconds * 0.7, k = n( m * 3.4 + vec2( 0.0, t ) ) * 0.6 + n( m * 8.0 - t ) * 0.4, rough = r * ( 0.86 + 0.14 * n( vec2( atan( vP.y, vP.x ) * 5.0, vMore.y ) ) );
    float in_ = 1.0 - smoothstep( rough * 0.72, rough, far ), hot = smoothstep( 0.45, 0.8, k ) * in_;
    c = mix( vec3( 0.045, 0.02, 0.012 ), mix( vec3( 0.75, 0.16, 0.03 ), vec3( 1.0, 0.62, 0.22 ), smoothstep( 0.6, 0.95, k ) ), hot ); a = in_ * ( 0.62 + 0.38 * hot );
  } else if ( kind == 8 ) { // a soft light
    a = pow( max( 0.0, 1.0 - d ), 1.0 + vMore.x ); a *= a;
  } else if ( kind == 9 ) { // a tile, edged
    vec2 e = vSize - abs( m ); float s = min( e.x, e.y ); a = within( -s ) * vMore.x + line( s - vMore.z, vMore.z ) * vMore.y;
  } else if ( kind == 10 ) { // a sign in chalk
    vec2 uv = ( vec2( mod( vMore.x, ${ROW}.0 ), floor( vMore.x / ${ROW}.0 ) ) + vP * 0.5 + 0.5 ) / ${ROW}.0;
    a = texture2D( signs, uv ).a * mix( 1.0, 0.45 + 0.75 * n( m * 46.0 ), vMore.y );
  } else if ( kind == 11 ) { // a band: right up against him is safe
    float in_ = within( far - r ) * within( vMore.x - far );
    a = in_ * 0.42 * ( 0.35 + 0.65 * vMore.y ) + ( line( far - r + 0.02, 0.02 ) + line( far - vMore.x - 0.02, 0.02 ) ) * ( 0.3 + 0.6 * vMore.y );
  } else if ( kind == 12 ) { // a crescent: the edge of a blow that went on without the blade
    float turn = abs( atan( vP.y, vP.x ) ), k = smoothstep( 0.62, 0.97, d ) * ( 1.0 - smoothstep( 0.97, 1.0, d ) );
    a = k * k * ( 1.0 - smoothstep( 0.55, 1.05, turn ) );
  } else if ( kind == 13 ) { // the health of a foe
    vec2 e = vSize - abs( m ); float s = min( e.x, e.y ), k = vP.x * 0.5 + 0.5, w = 0.014;
    c = s < w ? c : k * vSize.x * 2.0 < w + ( vSize.x * 2.0 - w * 2.0 ) * vMore.x ? ( vMore.y > 0.5 && vP.y < 0.0 ? vec3( 0.42, 0.55, 0.62 ) : ( vMore.y < -0.5 ? vec3( 0.24, 0.50, 0.20 ) : vec3( 0.64, 0.14, 0.10 ) ) * ( vP.y < -0.2 ? 1.2 : 1.0 ) ) : vec3( 0.17, 0.065, 0.055 );
    a = s < w ? 0.95 : 0.92;
  } else if ( kind == 14 ) { // a penumbra on stone below a falling object
    a = 1.0 - smoothstep( 0.18, 1.0, d );
  }
  a *= vTint.a;
  if ( a < 0.003 ) discard;
  gl_FragColor = vec4( c * a, a * ( 1.0 - vGlow ) );
}`;

/** Red, green and blue from 0 to 1, as they are seen. */
export type Tone = readonly [number, number, number];
export const tone = (hex: number): Tone => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

let chalk: THREE.CanvasTexture | null = null;
/** All the signs, white on nothing. */
function signSheet(): THREE.CanvasTexture {
  if (chalk) return chalk;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ROW * CELL;
  const g = canvas.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = CELL * 0.075;
  g.lineCap = g.lineJoin = 'round';
  SIGNS.forEach((sign, i) => {
    const [cx, cy, r] = [((i % ROW) + 0.5) * CELL, (Math.floor(i / ROW) + 0.5) * CELL, CELL * 0.4];
    for (const line of sign.lines) {
      g.beginPath();
      line.forEach(([x, y], k) => (k ? g.lineTo(cx + x * r, cy + y * r) : g.moveTo(cx + x * r, cy + y * r)));
      g.stroke();
    }
  });
  chalk = new THREE.CanvasTexture(canvas);
  chalk.flipY = false;
  return chalk;
}

export class Marks {
  private readonly at = new Float32Array(MOST * 4);
  private readonly size = new Float32Array(MOST * 4);
  private readonly tint = new Float32Array(MOST * 4);
  private readonly more = new Float32Array(MOST * 4);
  private readonly glow = new Float32Array(MOST);
  private n = 0;
  private readonly shape = new THREE.InstancedBufferGeometry();
  private readonly mesh: THREE.Mesh;
  private readonly clock = { value: 0 };
  /** Whether what is drawn next adds light, rather than covering what is under it. */
  private light = 0;

  /** over: in front of everything, whatever stands before it. */
  constructor(scene: THREE.Scene, over = false) {
    const g = this.shape;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, data, k] of [
      ['at', this.at, 4],
      ['size', this.size, 4],
      ['tint', this.tint, 4],
      ['more', this.more, 4],
      ['glow', this.glow, 1],
    ] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, k).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: V,
        fragmentShader: F,
        uniforms: { seconds: this.clock, signs: { value: signSheet() } },
        transparent: true,
        depthWrite: false,
        depthTest: !over,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = over ? 20 : 4;
    scene.add(this.mesh);
  }

  /** Everything from the last frame is wiped off. */
  begin(seconds: number): void {
    this.n = 0;
    this.light = 0;
    this.clock.value = seconds;
  }
  end(): void {
    this.shape.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const name of ['at', 'size', 'tint', 'more', 'glow']) {
      const a = this.shape.attributes[name] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  /** What follows shines, or covers. */
  shining(on: boolean): this {
    this.light = on ? 1 : 0;
    return this;
  }

  private put(kind: number, x: number, h: number, y: number, turn: number, wide: number, deep: number, face: boolean | 2, c: Tone, alpha: number, a = 0, b = 0, k = 0, d = 0): void {
    if (this.n >= MOST || alpha <= 0) return;
    const i = this.n++ * 4;
    this.at[i] = x;
    this.at[i + 1] = h;
    this.at[i + 2] = y;
    this.at[i + 3] = turn;
    this.size[i] = wide;
    this.size[i + 1] = deep;
    this.size[i + 2] = kind;
    this.size[i + 3] = Number(face);
    this.tint[i] = c[0];
    this.tint[i + 1] = c[1];
    this.tint[i + 2] = c[2];
    this.tint[i + 3] = alpha;
    this.more[i] = a;
    this.more[i + 1] = b;
    this.more[i + 2] = k;
    this.more[i + 3] = d;
    this.glow[i / 4] = this.light;
  }

  /** A disc filled as far as `full` says, with a rim. */
  disc(x: number, y: number, r: number, c: Tone, wash: number, full: number, rim: number, h = 0.02): void {
    this.put(0, x, h, y, 0, r, r, false, c, 1, full, wash, rim, 0.02);
  }
  ring(x: number, y: number, r: number, wide: number, c: Tone, alpha: number, wash = 0, h = 0.02): void {
    this.put(1, x, h, y, 0, r, r, false, c, alpha, wide / 2, wash);
  }
  /** The same, facing you, somewhere off the floor. */
  halo(x: number, h: number, y: number, r: number, wide: number, c: Tone, alpha: number): void {
    this.put(1, x, h, y, 0, r, r, true, c, alpha, wide / 2, 0);
  }
  slice(x: number, y: number, r: number, facing: number, half: number, c: Tone, full: number, pale: boolean): void {
    this.put(2, x, 0.02, y, facing, r, r, false, c, 0.35 + 0.65 * full, half, full, full, pale ? 1 : 0);
  }
  band(x: number, y: number, inner: number, outer: number, c: Tone, full: number): void {
    this.put(11, x, 0.02, y, 0, outer, outer, false, c, 1, inner, full);
  }
  /** A strip that starts at a spot and runs `long` metres one way. */
  lane(x: number, y: number, facing: number, long: number, half: number, c: Tone, full: number, pale: boolean, h = 0.02): void {
    this.put(3, x + (Math.cos(facing) * long) / 2, h, y + (Math.sin(facing) * long) / 2, facing, long / 2, half, false, c, 0.35 + 0.65 * full, full, pale ? 1 : 0);
  }
  streak(x: number, y: number, facing: number, long: number, wide: number, c: Tone, alpha: number, h = 0.02, upright = false): void {
    this.put(4, x + (Math.cos(facing) * long) / 2, h, y + (Math.sin(facing) * long) / 2, facing, long / 2, wide, upright ? 2 : false, c, alpha);
  }
  ice(x: number, y: number, r: number, seed: number, alpha: number): void {
    this.put(5, x, 0.018, y, 0, r, r, false, [0.62, 0.77, 0.84], alpha, 0, (seed * 1.7) % 19);
  }
  holy(x: number, y: number, r: number, seed: number, alpha: number): void {
    this.put(6, x, 0.018, y, 0, r, r, false, [0.93, 0.8, 0.52], alpha, 0, seed);
  }
  burning(x: number, y: number, r: number, seed: number, alpha: number): void {
    this.put(7, x, 0.016, y, 0, r, r, false, [1, 1, 1], alpha, 0, (seed * 2.3) % 17);
  }
  /** Light with nothing in it: on the floor, or hanging in the air. soft: how quickly it falls away. */
  gleam(x: number, h: number, y: number, wide: number, deep: number, c: Tone, alpha: number, face = true, soft = 0): void {
    this.put(8, x, h, y, 0, wide, deep, face, c, alpha, soft);
  }
  /** Soft projected shadow, whose outside edge matches the falling object's impact radius. */
  shadow(x: number, y: number, radius: number, opacity: number): void {
    this.put(14, x, 0.014, y, 0, radius, radius, false, [0, 0, 0], opacity);
  }
  tile(x: number, y: number, half: number, c: Tone, wash: number, rim: number, wide = 0.02, h = 0.02, deep = half): void {
    this.put(9, x, h, y, 0, half, deep, false, c, 1, wash, rim, wide);
  }
  /** One of the signs; dusty: in chalk, rather than cut or alight. */
  sign(mark: number, x: number, y: number, r: number, c: Tone, alpha: number, dusty = true, h = 0.02): void {
    this.put(10, x, h, y, 0, r / 0.8, r / 0.8, false, c, alpha, mark, dusty ? 1 : 0);
  }
  /** The same, standing up and facing you. */
  signUp(mark: number, x: number, h: number, y: number, r: number, c: Tone, alpha: number): void {
    this.put(10, x, h, y, 0, r / 0.8, r / 0.8, true, c, alpha, mark, 0);
  }
  crescent(x: number, h: number, y: number, r: number, facing: number, c: Tone, alpha: number): void {
    this.put(12, x, h, y, facing, r, r, false, c, alpha);
  }
  /** How much is left of a foe. ward: someone else is taking half of what is done to it. */
  /** friend: a companion's, filled green so that it is not mistaken for a foe's. */
  health(x: number, h: number, y: number, wide: number, share: number, c: Tone, ward: boolean, friend = false): void {
    this.put(13, x, h, y, 0, wide / 2, 0.055, true, c, 1, share, friend ? -1 : ward ? 1 : 0);
  }
  drop(x: number, h: number, y: number, r: number, c: Tone, alpha: number): void {
    this.put(0, x, h, y, 0, r, r, true, c, alpha, 1, 1, 0, 0.01);
  }
}