/**
 * The light of everything that burns, worked out once for every spot of the level. Four flat maps, one above the other, say how much
 * light comes by, and from where; walls, pillars and furniture stand in its way. The graphics card does it, a few lights at a time.
 *
 * A: colour of the light, and how much of the moon is seen.  B: where it comes from, weighed by brightness, and how open the spot is.
 * C: what bounces back off the stones, in one coarse map.
 */
import * as THREE from 'three';
import { type Dungeon, Tile, tileAt } from '../../sim/dungeon/types';
import { RISE, SLICES, shared } from './shade';
import { small } from './load';

/** Texels to a metre. */
const FINE = small ? 4 : 6;
const COARSE = 1.5;
/** How far a distance is kept, and how high the walls are taken to be. */
const FAR = 2;
export const WALL_TOP = 2.16;
/** Heights of the four maps: the lowest lies just over the floor. */
const HEIGHT = (s: number) => (s === 0 ? 0.06 : s * RISE);

export interface Lamp {
  x: number;
  y: number;
  h: number;
  colour: [number, number, number];
  /** Metres it reaches. */
  reach: number;
}
/** Something that stands in the light: a round thing, or a box when w and d are given. */
export interface Block {
  x: number;
  y: number;
  r: number;
  h: number;
  w?: number;
  d?: number;
}
interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const QUAD_V = /* glsl */ `
in vec3 position; in vec4 lamp; in vec4 tint; in float level;
uniform vec4 size; out vec2 at; flat out vec4 vLamp; flat out vec3 vTint; flat out float vH;
void main() {
  vec2 p = lamp.xy + position.xy * 2.0 * lamp.w;
  p = clamp( p, vec2( 0.0 ), size.xy );
  at = p; vLamp = lamp; vTint = tint.rgb; vH = level < 0.5 ? 0.06 : level * ${RISE.toFixed(2)};
  gl_Position = vec4( ( p / size.xy + vec2( mod( level, 2.0 ), floor( level * 0.5 ) ) ) - 1.0, 0.0, 1.0 );
}`;

const TRACE = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D blocks; uniform vec4 size; in vec2 at;
layout( location = 0 ) out vec4 oA; layout( location = 1 ) out vec4 oB;
/** Metres to the nearest thing that is higher than y: walls and pillars in red, lower things in green, their height in blue. */
float clear( vec2 p, float y ) {
  vec4 b = texture( blocks, p / size.xy );
  float d = y < ${WALL_TOP.toFixed(2)} ? b.r * ${FAR.toFixed(1)} : ${FAR.toFixed(1)};
  if ( y < b.b * 2.55 ) d = min( d, b.g * ${FAR.toFixed(1)} );
  return d;
}
float seen( vec2 from, float y, vec2 way, float len, float rise, float wide ) {
  float t = 0.10, open = 1.0;
  for ( int i = 0; i < 30; i ++ ) {
    if ( t > len ) break;
    float d = clear( from + way * t, y + rise * t );
    open = min( open, d * len / ( t * wide ) );
    if ( open < 0.02 ) return 0.0;
    t += clamp( d, 0.05, 1.0 );
  }
  return smoothstep( 0.0, 1.0, open );
}`;

const LAMP_F = /* glsl */ `${TRACE}
flat in vec4 vLamp; flat in vec3 vTint; flat in float vH;
void main() {
  vec3 to = vec3( vLamp.xy - at, vLamp.z - vH );
  float far2 = dot( to, to ), reach2 = vLamp.w * vLamp.w;
  if ( far2 >= reach2 ) discard;
  float w = 1.0 - far2 * far2 / ( reach2 * reach2 ), len = max( length( to.xy ), 1e-3 );
  float v = seen( at, vH, to.xy / len, len - 0.16, to.z / len, 0.30 );
  vec3 c = vTint * ( w * w * v / ( far2 + 0.05 ) );
  oA = vec4( c, 0.0 );
  oB = vec4( vec3( to.x, to.z, to.y ) / sqrt( far2 ) * dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0 );
}`;

const FULL_V = /* glsl */ `in vec3 position; in float level; uniform vec4 size; out vec2 at; flat out float vH;
void main() { at = ( position.xy + 0.5 ) * size.xy; vH = level < 0.5 ? 0.06 : level * ${RISE.toFixed(2)}; gl_Position = vec4( ( position.xy + 0.5 + vec2( mod( level, 2.0 ), floor( level * 0.5 ) ) ) - 1.0, 0.0, 1.0 ); }`;

const NIGHT_F = /* glsl */ `${TRACE}
uniform vec3 moon; flat in float vH;
void main() {
  float flat_ = length( moon.xz ), rise = moon.y / flat_;
  float v = seen( at, vH, moon.xz / flat_, max( 0.0, ( ${WALL_TOP.toFixed(2)} - vH ) / rise ), rise, 0.55 );
  float d = clear( at, vH );
  oA = vec4( 0.0, 0.0, 0.0, v );
  oB = vec4( 0.0, 0.0, 0.0, mix( 0.42, 1.0, smoothstep( 0.0, 0.62, d ) ) );
}`;

const SPREAD_F = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D from; uniform sampler2D blocks; uniform vec4 size; uniform vec2 along; uniform float gather; in vec2 at; out vec4 oA;
float open( vec2 p ) { return smoothstep( 0.0, 0.12, texture( blocks, p / size.xy ).r ); }
vec3 look( vec2 p ) {
  vec2 uv = p / size.xy;
  if ( gather < 0.5 ) return texture( from, uv ).rgb;
  return ( texture( from, uv * 0.5 ).rgb + texture( from, ( uv + vec2( 1.0, 0.0 ) ) * 0.5 ).rgb * 0.5 ) * gather;
}
void main() {
  vec3 sum = look( at ) * 0.16; float all = 0.16;
  for ( int s = -1; s <= 1; s += 2 ) {
    float pass = 1.0;
    for ( int i = 1; i <= 7; i ++ ) {
      vec2 p = at + along * float( i * s ) * 0.55;
      pass *= max( open( p ), 0.25 );
      float k = exp( -float( i * i ) * 0.055 ) * 0.16;
      sum += look( p ) * k * pass; all += k;
    }
  }
  oA = vec4( sum / all, 1.0 );
}`;

export class Field {
  private readonly targets: THREE.WebGLRenderTarget;
  private readonly bounce: THREE.WebGLRenderTarget[];
  private readonly blocks: THREE.DataTexture;
  private readonly size: THREE.Vector4;
  private readonly w: number;
  private readonly h: number;
  private readonly eye = new THREE.Camera();
  private readonly lampScene = new THREE.Scene();
  private readonly lampMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly nightMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly spreadMesh: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  private lamps: Lamp[] = [];
  private things: Block[] = [];
  private tiles: Dungeon;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    d: Dungeon,
    moon: THREE.Vector3,
  ) {
    this.tiles = d;
    // No side longer than any graphics card can draw on, however large the level.
    const fine = Math.min(FINE, 2040 / Math.max(d.width, d.height));
    this.w = Math.round(d.width * fine);
    this.h = Math.round(d.height * fine);
    this.size = new THREE.Vector4(d.width, d.height, 1 / this.w, 1 / this.h);
    const soft = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false } as const;
    this.targets = new THREE.WebGLRenderTarget(this.w * 2, this.h * 2, { ...soft, count: 2 });
    this.bounce = [0, 1].map(() => new THREE.WebGLRenderTarget(Math.round(d.width * COARSE), Math.round(d.height * COARSE), soft));
    this.blocks = new THREE.DataTexture(new Uint8Array(this.w * this.h * 4), this.w, this.h, THREE.RGBAFormat);
    this.blocks.minFilter = this.blocks.magFilter = THREE.LinearFilter;

    const size = { value: this.size };
    const blocks = { value: this.blocks };
    const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true, glslVersion: THREE.GLSL3 } as const;
    this.lampMesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.RawShaderMaterial({ vertexShader: QUAD_V, fragmentShader: LAMP_F, uniforms: { size, blocks }, ...add }));
    this.nightMesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.RawShaderMaterial({ vertexShader: FULL_V, fragmentShader: NIGHT_F, uniforms: { size, blocks, moon: { value: moon.clone().normalize() } }, ...add }));
    this.spreadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.RawShaderMaterial({
        vertexShader: 'in vec3 position; uniform vec4 size; out vec2 at; void main() { at = ( position.xy + 0.5 ) * size.xy; gl_Position = vec4( position.xy * 2.0, 0.0, 1.0 ); }',
        fragmentShader: SPREAD_F,
        uniforms: { size, blocks, from: { value: null }, along: { value: new THREE.Vector2() }, gather: { value: 0 } },
        depthTest: false,
        depthWrite: false,
        glslVersion: THREE.GLSL3,
      }),
    );
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const m of [this.lampMesh, this.nightMesh]) {
      m.geometry.setIndex(plane.index);
      m.geometry.setAttribute('position', plane.attributes.position);
      m.frustumCulled = false;
    }
    this.nightMesh.geometry.setAttribute('level', new THREE.InstancedBufferAttribute(new Float32Array(SLICES).map((_, i) => i), 1));
    this.nightMesh.geometry.instanceCount = SLICES;
    this.spreadMesh.frustumCulled = false;
    this.lampScene.add(this.lampMesh, this.nightMesh, this.spreadMesh);
    shared.fieldA.value = this.targets.textures[0];
    shared.fieldB.value = this.targets.textures[1];
    shared.fieldC.value = this.bounce[0].texture;
    shared.fieldSize.value.copy(this.size);
  }

  private draw(mesh: THREE.Mesh, target: THREE.WebGLRenderTarget, area: Area | null): void {
    const r = this.renderer;
    for (const m of [this.lampMesh, this.nightMesh, this.spreadMesh]) m.visible = m === mesh;
    const auto = r.autoClear;
    r.autoClear = false;
    if (area && target === this.targets) {
      // The same piece of each of the four maps
      for (let s = 0; s < SLICES; s++) {
        const [x0, y0, x1, y1] = this.texels(area);
        target.scissor.set(x0 + (s % 2) * this.w, y0 + (s >> 1) * this.h, x1 - x0, y1 - y0);
        target.scissorTest = true;
        r.setRenderTarget(target);
        r.render(this.lampScene, this.eye);
      }
      target.scissorTest = false;
    } else {
      r.setRenderTarget(target);
      r.render(this.lampScene, this.eye);
    }
    r.setRenderTarget(null);
    r.autoClear = auto;
  }

  private texels(a: Area): [number, number, number, number] {
    const k = this.w / this.tiles.width;
    return [Math.max(0, Math.floor(a.x0 * k)), Math.max(0, Math.floor(a.y0 * k)), Math.min(this.w, Math.ceil(a.x1 * k)), Math.min(this.h, Math.ceil(a.y1 * k))];
  }

  /** Writes down how far every spot is from the nearest wall, and from the nearest thing. */
  private survey(area: Area): void {
    const { tiles: d, w } = this;
    const px = this.blocks.image.data as Uint8Array;
    const [x0, y0, x1, y1] = this.texels(area);
    const k = w / d.width;
    const near: Block[][] = [];
    const cell = (x: number, y: number) => Math.floor(y / 4) * 512 + Math.floor(x / 4);
    for (const b of this.things) {
      const reach = Math.max(b.r, (b.w ?? 0) / 2, (b.d ?? 0) / 2) + FAR;
      for (let y = Math.floor((b.y - reach) / 4); y <= Math.floor((b.y + reach) / 4); y++) for (let x = Math.floor((b.x - reach) / 4); x <= Math.floor((b.x + reach) / 4); x++) if (x >= 0 && y >= 0) (near[y * 512 + x] ??= []).push(b);
    }
    // Low where the wall behind is drawn low, or its top would lie in a shadow that nothing casts
    const tall = (tx: number, ty: number) => {
      const h = heightOf(d, tx, ty);
      return h > 0 ? h : tileAt(d, tx, ty) === Tile.Void ? WALL_TOP : 0;
    };
    const heights = new Float32Array(d.width * d.height);
    for (let ty = 0; ty < d.height; ty++) for (let tx = 0; tx < d.width; tx++) heights[ty * d.width + tx] = tall(tx, ty);
    for (let j = y0; j < y1; j++) {
      const y = (j + 0.5) / k;
      const ty = Math.floor(y);
      for (let i = x0; i < x1; i++) {
        const x = (i + 0.5) / k;
        const tx = Math.floor(x);
        let wall = FAR;
        let low = FAR;
        let high = 0;
        for (let v = Math.max(0, ty - 2); v <= Math.min(d.height - 1, ty + 2); v++) {
          for (let u = Math.max(0, tx - 2); u <= Math.min(d.width - 1, tx + 2); u++) {
            const h = heights[v * d.width + u];
            if (!h) continue;
            const dx = Math.max(u - x, x - u - 1, 0);
            const dy = Math.max(v - y, y - v - 1, 0);
            const far = Math.sqrt(dx * dx + dy * dy);
            if (h >= WALL_TOP) {
              if (far < wall) wall = far;
            } else if (far < low) {
              low = far;
              high = h;
            }
          }
        }
        const here = near[cell(x, y)];
        if (here) {
          for (const b of here) {
            const far = b.w ? Math.hypot(Math.max(Math.abs(x - b.x) - b.w / 2, 0), Math.max(Math.abs(y - b.y) - (b.d ?? b.w) / 2, 0)) : Math.max(0, Math.hypot(x - b.x, y - b.y) - b.r);
            if (b.h >= WALL_TOP) {
              if (far < wall) wall = far;
            } else if (far < low) {
              low = far;
              high = b.h;
            }
          }
        }
        const at = (j * w + i) * 4;
        px[at] = (wall / FAR) * 255;
        px[at + 1] = (low / FAR) * 255;
        px[at + 2] = high * 100;
        px[at + 3] = 255;
      }
    }
    this.blocks.needsUpdate = true;
  }

  private load(lamps: Lamp[], share = 1): void {
    const g = this.lampMesh.geometry;
    const n = lamps.length * SLICES;
    const at = new Float32Array(n * 4);
    const tint = new Float32Array(n * 4);
    const level = new Float32Array(n);
    lamps.forEach((l, i) => {
      for (let s = 0; s < SLICES; s++) {
        at.set([l.x, l.y, l.h, l.reach], (i * SLICES + s) * 4);
        tint.set([l.colour[0] * share, l.colour[1] * share, l.colour[2] * share, 1], (i * SLICES + s) * 4);
        level[i * SLICES + s] = s;
      }
    });
    g.setAttribute('lamp', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
    g.setAttribute('level', new THREE.InstancedBufferAttribute(level, 1));
    g.instanceCount = n;
  }

  /** Works everything out: all of it, or again for one part of the level. Gives way between a few lights and the next. */
  async light(d: Dungeon, lamps: Lamp[], things: Block[], area: Area | null = null, rest: () => Promise<void> = async () => {}): Promise<void> {
    this.tiles = d;
    this.lamps = lamps;
    this.things = things;
    this.survey(area ? grow(area, FAR) : { x0: 0, y0: 0, x1: d.width, y1: d.height });
    const r = this.renderer;
    const before = r.getClearColor(new THREE.Color());
    const alpha = r.getClearAlpha();
    r.setClearColor(0, 0);
    if (area) {
      for (let s = 0; s < SLICES; s++) {
        const [x0, y0, x1, y1] = this.texels(area);
        this.targets.scissor.set(x0 + (s % 2) * this.w, y0 + (s >> 1) * this.h, x1 - x0, y1 - y0);
        this.targets.scissorTest = true;
        r.setRenderTarget(this.targets);
        r.clear(true, false, false);
      }
      this.targets.scissorTest = false;
    } else {
      r.setRenderTarget(this.targets);
      r.clear(true, false, false);
    }
    r.setRenderTarget(null);
    r.setClearColor(before, alpha);
    this.draw(this.nightMesh, this.targets, area);
    const few = area ? 40 : 12;
    const near = area ? lamps.filter((l) => l.x + l.reach > area.x0 && l.x - l.reach < area.x1 && l.y + l.reach > area.y0 && l.y - l.reach < area.y1) : lamps;
    for (let i = 0; i < near.length; i += few) {
      this.load(near.slice(i, i + few));
      this.draw(this.lampMesh, this.targets, area);
      if (!area) await rest();
    }
    this.scatter();
  }

  /** One lamp grows brighter, or dimmer when share is below nothing. */
  change(lamp: Lamp, share: number): void {
    this.load([lamp], share);
    this.draw(this.lampMesh, this.targets, null);
  }

  /** What comes back off the stones. */
  scatter(): void {
    const u = this.spreadMesh.material.uniforms;
    const pass = (from: THREE.Texture, to: number, x: number, y: number, gather: number) => {
      u.from.value = from;
      u.along.value.set(x, y);
      u.gather.value = gather;
      this.draw(this.spreadMesh, this.bounce[to], null);
    };
    pass(this.targets.textures[0], 1, 1, 0, 0.17);
    pass(this.bounce[1].texture, 0, 0, 1, 0);
    pass(this.bounce[0].texture, 1, 0.7, 0.7, 0);
    pass(this.bounce[1].texture, 0, 0.7, -0.7, 0);
  }

  /** The lights that matter most to somebody standing here, strongest first. */
  strongest(x: number, y: number, more: Lamp[] = []): Lamp[] {
    const pull = (l: Lamp) => {
      const far2 = (l.x - x) ** 2 + (l.y - y) ** 2;
      return far2 > l.reach ** 2 ? 0 : (l.colour[0] + l.colour[1]) / (far2 + 1.4);
    };
    return [...this.lamps, ...more].map((l) => ({ l, k: pull(l) })).filter((a) => a.k > 0.02).sort((a, b) => b.k - a.k).slice(0, 4).map((a) => a.l);
  }

  dispose(): void {
    this.targets.dispose();
    for (const b of this.bounce) b.dispose();
    this.blocks.dispose();
    for (const m of [this.lampMesh, this.nightMesh, this.spreadMesh]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

const grow = (a: Area, by: number): Area => ({ x0: a.x0 - by, y0: a.y0 - by, x1: a.x1 + by, y1: a.y1 + by });

/** How high a wall is drawn: low where a tall one would hide the floor behind it. */
export const LOW = 0.4;
export const MID = 1.14;
const walkable = (d: Dungeon, x: number, y: number): boolean => {
  const t = tileAt(d, x, y);
  return t !== Tile.Void && t !== Tile.Wall && t !== Tile.Forest;
};
export function heightOf(d: Dungeon, x: number, y: number): number {
  if (tileAt(d, x, y) !== Tile.Wall) return 0;
  if (walkable(d, x, y - 1)) return LOW;
  if (walkable(d, x, y - 2)) return MID;
  return WALL_TOP;
}
void HEIGHT;
