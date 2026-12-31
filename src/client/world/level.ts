/** The stones of a level: floors, water, walls and all that stands still in it, put together from the map the rules use. */
import * as THREE from 'three';
import { Depths } from './depths';
import { mineralFloor } from './depthsPatina';
import { type Dungeon, type Prop, Tile, inSecret, isFloor, isFloorTile, tileAt } from '../../sim/dungeon/types';
import { Crowd, type View } from './crowd';
import { type Block, LOW, type Lamp, MID, WALL_TOP, heightOf } from './field';
import { type Model, type Skin, model, skin } from './load';
import { PER_WATT, lit } from './shade';

export type Sheet = 'hall' | 'wild' | 'ship' | 'relics';
/** Made of the same stuff as all of its sheet, but dyed on its own, and faded on its own from there (0) to gone (1). */
export type Dyed = THREE.MeshStandardMaterial & { thin: { value: number } };
export type MachineSheet = 'claw' | 'orecart' | 'steamvent' | 'lavaflow' | 'spikeworks';
export interface Kit {
  machines?: Partial<Record<MachineSheet, { model: Model<{ gap?: number }>; make: () => THREE.MeshStandardMaterial }>>;
  walls: Model<{ proud: number }>;
  sheets: Record<Sheet, Model<unknown>>;
  /** What all things of one sheet are made of. */
  stuff: Record<Sheet | 'walls', THREE.MeshStandardMaterial>;
  floors: Record<'flagstone' | 'planks' | 'earth' | 'cap', Skin>;
  dyed(sheet: Sheet | 'walls'): Dyed;
}

/** The Depths' raised tines: paler than the grate they stand in, and faintly their own light, or the dark takes them. */
export function tineIron(make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = make();
  m.color.setScalar(3);
  m.emissive.setRGB(0.22, 0.17, 0.11);
  return m;
}

/** Things in front of the player turn to a fine mesh one can look through. xyz: the player; w: how much. */
export const seeThrough = { value: new THREE.Vector4(0, 0, 0, 1) };
const HOLE = /* glsl */ `
	{
		vec3 eye = cameraPosition, to = seeThrough.xyz - eye; float len = length( to ); to /= len;
		float along = dot( vAt - eye, to ), off = length( vAt - eye - to * along );
		float hide = seeThrough.w * ( 1.0 - smoothstep( 0.55, 1.05, off ) ) * smoothstep( 0.35, 0.8, len - along );
		if ( hide > 0.02 ) { ivec2 q = ivec2( gl_FragCoord.xy ) & 3; int k = q.x ^ q.y; float m = float( ( ( k & 1 ) << 3 ) | ( ( q.x & 1 ) << 2 ) | ( k & 2 ) | ( ( q.x & 2 ) >> 1 ) ) / 16.0 + 0.03; if ( m < hide * 0.8 ) discard; }
	}`;
const FADE = /* glsl */ `
	if ( thin > 0.01 ) { ivec2 q = ivec2( gl_FragCoord.xy ) & 3; int k = q.x ^ q.y; float m = float( ( ( k & 1 ) << 3 ) | ( ( q.x & 1 ) << 2 ) | ( k & 2 ) | ( ( q.x & 2 ) >> 1 ) ) / 16.0 + 0.03; if ( m < thin ) discard; }`;
const withHole = (f: string): string =>
  f.replace('varying vec3 vAt;', 'varying vec3 vAt; uniform vec4 seeThrough; uniform float thin;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${HOLE}${FADE}`);

/** Load only the rig sheets required by this realm. Keep maps and meshes, not per-level materials. */
export async function loadMachine(kit: Kit, env: THREE.Texture, name: MachineSheet) {
  const sheets = kit.machines ??= {};
  if (sheets[name]) return;
  const [mesh, s] = await Promise.all([model<{ gap?: number }>(name), skin(name, { sharp: 8 })]);
  const make = () => lit(new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, roughnessMap: s.detail, metalnessMap: s.detail,
    metalness: 0.85, envMap: env, envMapIntensity: 1.5,
  }), { off: 0.13, glows: true, shines: true });
  sheets[name] = { model: mesh, make };
}

export async function loadKit(env: THREE.Texture): Promise<Kit> {
  const names = ['hall', 'wild', 'ship', 'relics'] as const;
  const [walls, wallSkin, sheets, skins, floors] = await Promise.all([
    model<{ proud: number }>('walls'),
    skin('walls', { sharp: 8 }),
    Promise.all(names.map((n) => model(n))),
    Promise.all(names.map((n) => skin(n))),
    Promise.all((['flagstone', 'planks', 'earth', 'cap'] as const).map((n) => skin(n, { tiles: true, sharp: 8 }))),
  ]);
  const made = (s: Skin, metal: boolean): Dyed => {
    const thin = { value: 0 };
    const m = lit(
      new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.detail, metalnessMap: metal ? s.detail : null, roughness: 1, metalness: metal ? 0.85 : 0, envMap: metal ? env : null, envMapIntensity: 1.5 }),
      { off: metal ? 0.13 : 0.2, glows: metal, shines: metal, uniforms: { seeThrough, thin }, fragment: metal ? withHole : undefined, key: metal ? 'thing' : 'wall' },
    );
    return Object.assign(m, { thin });
  };
  const dyed: Kit['dyed'] = (sheet) => (sheet === 'walls' ? made(wallSkin, false) : made(skins[names.indexOf(sheet)], true));
  const stuff = Object.fromEntries([...names, 'walls' as const].map((n) => [n, dyed(n)])) as unknown as Kit['stuff'];
  return { walls, sheets: Object.fromEntries(names.map((n, i) => [n, sheets[i]])) as Kit['sheets'], stuff, floors: { flagstone: floors[0], planks: floors[1], earth: floors[2], cap: floors[3] }, dyed };
}

const stood = new WeakSet<THREE.BufferGeometry>();
/** A part of a model standing up: they are made lying on their back, as Blender has it. */
export function upright(m: Model<unknown>, part: string): THREE.BufferGeometry {
  const g = m.geometry(part);
  if (!stood.has(g)) {
    g.rotateX(-Math.PI / 2);
    stood.add(g);
  }
  return g;
}

/** Stable pseudo-random number for a tile, so that a level looks the same at every visit. */
export function hash(x: number, y: number, k: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How each light burns: watts, how far it carries, its colour, and how high the middle of the flame is. */
export const BURNS: Record<Dungeon['lights'][number]['kind'], { watts: number; reach: number; colour: [number, number, number]; h: number }> = {
  torch: { watts: 92, reach: 9.5, colour: [1, 0.47, 0.17], h: 1.88 },
  brazier: { watts: 125, reach: 10, colour: [1, 0.46, 0.16], h: 1.35 },
  campfire: { watts: 120, reach: 10, colour: [1, 0.43, 0.14], h: 0.75 },
  lantern: { watts: 62, reach: 8, colour: [1, 0.58, 0.27], h: 1.55 },
  moon: { watts: 1500, reach: 13, colour: [0.52, 0.72, 1], h: 7 },
};

/** Which sheet a thing is in, how it stands in the light, and whether it may be turned about. */
interface Look {
  sheet: 'hall' | 'wild' | 'ship';
  part?: string;
  block?: Omit<Block, 'x' | 'y'>[];
  turn?: 'any' | 'little';
  scale?: number;
}
const LOOKS: Partial<Record<Prop['kind'], Look>> = {
  pillar: { sheet: 'hall', part: 'pillar', block: [{ r: 0.4, h: 2.4 }] },
  barrel: { sheet: 'hall', turn: 'any', block: [{ r: 0.32, h: 0.85 }] },
  crate: { sheet: 'hall', turn: 'little', block: [{ r: 0, w: 0.78, d: 0.78, h: 0.75 }] },
  table: { sheet: 'hall', turn: 'little', block: [{ r: 0, w: 1.6, d: 0.8, h: 0.72 }] },
  bench: { sheet: 'hall', turn: 'little', block: [{ r: 0, w: 1.4, d: 0.36, h: 0.42 }] },
  sarcophagus: { sheet: 'hall', block: [{ r: 0, w: 2.1, d: 1.0, h: 0.9 }] },
  bones: { sheet: 'hall', turn: 'any' },
  rubble: { sheet: 'hall', turn: 'any' },
  weaponrack: { sheet: 'hall', block: [{ r: 0, w: 1.5, d: 0.4, h: 1.4 }] },
  brazier: { sheet: 'hall', block: [{ r: 0.28, h: 0.8 }] },
  campfire: { sheet: 'hall' },
  bedroll: { sheet: 'hall', turn: 'any' },
  throne: { sheet: 'hall', block: [{ r: 0, w: 1.1, d: 0.9, h: 2.0 }], scale: 1.15 },
  banner: { sheet: 'hall' },
  chains: { sheet: 'hall' },
  pine: { sheet: 'wild', turn: 'any', block: [{ r: 0.3, h: 2.4 }] },
  deadtree: { sheet: 'wild', turn: 'any', block: [{ r: 0.2, h: 2.4 }] },
  rock: { sheet: 'wild', turn: 'any', block: [{ r: 0.45, h: 0.6 }] },
  mast: { sheet: 'ship', block: [{ r: 0.3, h: 2.4 }] },
  ribs: { sheet: 'ship', block: [{ r: 0, w: 2.2, d: 0.6, h: 1.2 }] },
  ropecoil: { sheet: 'ship', turn: 'any' },
  lantern: { sheet: 'ship' },
  anchor: { sheet: 'ship', block: [{ r: 0.3, h: 1.1 }] },
  cannon: { sheet: 'ship', block: [{ r: 0, w: 1.6, d: 0.6, h: 0.8 }] },
  wreckage: { sheet: 'ship', turn: 'any' },
  helm: { sheet: 'ship', block: [{ r: 0, w: 1.6, d: 0.5, h: 1.3 }] },
};

export interface Fire {
  x: number;
  y: number;
  /** Where the flame stands, how tall it is, and which light it belongs to. */
  h: number;
  size: number;
  light: number;
  secret: boolean;
}

const WET = /* glsl */ `
uniform sampler2D wetMap; uniform vec4 wetSize;
float wander( float a, float b ) { return 0.2 * sin( a * 2.3 + b * 1.1 ) + 0.13 * sin( a * 5.1 - b * 3.7 + 1.0 ) + 0.07 * sin( a * 11.3 + b * 9.1 ); }
float wetAt( vec2 p ) { return texture2D( wetMap, ( p + vec2( wander( p.y, p.x ), wander( p.x + 7.0, p.y ) ) ) * wetSize.zw ).r; }`;
const NOISE = /* glsl */ `
float h1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n1( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }`;

type FloorName = 'flagstone' | 'planks' | 'earth';
const floorName = (t: Tile): FloorName => (t === Tile.Planks ? 'planks' : t === Tile.Flagstone ? 'flagstone' : 'earth');
const isGround = (t: Tile) => isFloorTile(t) || t === Tile.Forest;

export class Level {
  readonly group = new THREE.Group();
  readonly lamps: Lamp[] = [];
  readonly fires: Fire[] = [];
  private readonly depths?: Depths;
  private readonly walls: Crowd;
  private readonly crowds: Record<'hall' | 'wild' | 'ship', Crowd>;
  private ground = new THREE.Group();
  private readonly wetMap: THREE.DataTexture;
  private readonly wet: Record<string, THREE.IUniform>;
  private readonly made: Record<string, THREE.Material>;
  /** Where each barrel and box was put, so that it can be taken away again, and which have been. */
  private readonly standing = new Map<number, { matrix: THREE.Matrix4 }>();
  private smashed = new Set<number>();
  /** The level as it is shown: with its secrets, or without. */
  d: Dungeon;
  revealed = false;

  constructor(
    readonly whole: Dungeon,
    private readonly kit: Kit,
  ) {
    this.d = whole.veiled ? { ...whole, tiles: whole.veiled } : whole;
    this.walls = new Crowd((p) => upright(kit.walls, p), kit.stuff.walls);
    this.crowds = Object.fromEntries((['hall', 'wild', 'ship'] as const).map((n) => [n, new Crowd((p) => upright(kit.sheets[n], p), kit.stuff[n])])) as Level['crowds'];
    this.wetMap = new THREE.DataTexture(new Uint8Array(whole.width * whole.height * 4), whole.width, whole.height, THREE.RGBAFormat);
    this.wetMap.minFilter = this.wetMap.magFilter = THREE.LinearFilter;
    this.wet = { wetMap: { value: this.wetMap }, wetSize: { value: new THREE.Vector4(whole.width, whole.height, 1 / whole.width, 1 / whole.height) } };
    if (whole.realm === 'depths') {
      this.depths = new Depths(kit, seeThrough, withHole, hash);
      this.group.add(this.depths.group);
    }
    this.made = this.materials();
    this.group.add(this.walls.group, ...Object.values(this.crowds).map((c) => c.group), this.ground);
    this.build();
  }

  private materials(): Record<string, THREE.Material> {
    const { floors } = this.kit;
    const plain = (s: Skin) => new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.detail, roughness: 1, metalness: 0, vertexColors: true });
    const damp = (f: string) =>
      f
        .replace('#include <common>', `#include <common>\n${WET}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\tfloat wet = wetAt( vAt.xz ), soak = smoothstep( 0.10, 0.5, wet );\n\tdiffuseColor.rgb *= mix( 1.0, 0.46, soak );\n\troughnessFactor = mix( roughnessFactor, 0.30, soak * 0.8 );');
    const out: Record<string, THREE.Material> = {};
    for (const n of ['flagstone', 'planks', 'earth'] as const) {
      out[n] = lit(plain(floors[n]), {
        off: 0.03, uniforms: this.depths ? { ...this.wet, oreGrain: { value: floors.earth.map } } : this.wet,
        fragment: this.depths ? f => mineralFloor(damp(f)) : damp, key: this.depths ? 'mineral' : 'floor',
      });
    }
    // Earth that has been carried in on to the stones, thick at the edge and lying in the joints further on
    const over = plain(floors.earth);
    over.transparent = true;
    over.depthWrite = false;
    over.polygonOffset = true;
    over.polygonOffsetFactor = -1;
    out.over = lit(over, {
      off: 0.03,
      key: 'over',
      uniforms: { ...this.wet, stoneHeight: { value: floors.flagstone.detail } },
      vertex: (v) => v.replace('#include <common>', '#include <common>\nattribute vec4 corners; varying vec4 vCorners; varying vec2 vIn; attribute vec2 inside;').replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvCorners = corners; vIn = inside;'),
      fragment: (f) =>
        damp(f)
          .replace('#include <common>', `#include <common>\nvarying vec4 vCorners; varying vec2 vIn; uniform sampler2D stoneHeight;\n${NOISE}`)
          .replace('#include <alphatest_fragment>', '{ float m = mix( mix( vCorners.x, vCorners.y, vIn.x ), mix( vCorners.z, vCorners.w, vIn.x ), vIn.y ); float dip = 1.0 - texture2D( stoneHeight, vMapUv ).r; diffuseColor.a = smoothstep( 0.32, 0.46, m + ( n1( vAt.xz * 2.3 ) - 0.5 ) * 0.26 + ( n1( vAt.xz * 7.1 ) - 0.5 ) * 0.12 + ( dip - 0.5 ) * 0.22 ); }'),
    });
    const cap = plain(floors.cap);
    out.cap = lit(cap, { off: 0.1, key: 'cap' });
    const water = new THREE.MeshStandardMaterial({ color: 0x0b1d20, roughness: 0.09, metalness: 0, transparent: true, depthWrite: false });
    out.water = lit(water, {
      off: 0.05,
      key: 'water',
      uniforms: this.wet,
      fragment: (f) =>
        f
          .replace('#include <common>', `#include <common>\n${WET}\n${NOISE}`)
          .replace(
            '#include <normal_fragment_maps>',
            `float deep = wetAt( vAt.xz );
	if ( deep < 0.44 ) discard;
	{
		vec2 p = vAt.xz; float t = seconds;
		vec2 slope = vec2( 0.0 );
		slope += 0.030 * cos( dot( p, vec2( 2.1, 1.3 ) ) + t * 1.1 ) * vec2( 2.1, 1.3 );
		slope += 0.022 * cos( dot( p, vec2( -1.7, 3.1 ) ) + t * 1.4 ) * vec2( -1.7, 3.1 );
		slope += 0.012 * cos( dot( p, vec2( 5.3, -4.2 ) ) + t * 2.2 ) * vec2( 5.3, -4.2 );
		slope += ( vec2( n1( p * 4.0 + t * 0.35 ), n1( p * 4.0 + 9.0 - t * 0.3 ) ) - 0.5 ) * 0.22;
		normal = normalize( ( viewMatrix * vec4( normalize( vec3( -slope.x, 1.6, -slope.y ) ), 0.0 ) ).xyz );
		float body = smoothstep( 0.44, 0.95, deep );
		diffuseColor.rgb = mix( vec3( 0.020, 0.046, 0.048 ), vec3( 0.010, 0.040, 0.047 ), body );
		diffuseColor.a = mix( 0.30, 0.80, body ) * smoothstep( 0.44, 0.50, deep );
		// a pale line where it touches the stone
		diffuseColor.rgb += vec3( 0.10, 0.12, 0.12 ) * smoothstep( 0.52, 0.47, deep + 0.02 * sin( t * 1.3 + p.x * 3.0 ) ) * 0.6;
	}`,
          ),
    });
    return out;
  }

  /** Lays everything out for the tiles as they are shown at present. */
  private build(): void {
    this.buildWater();
    this.buildGround();
    this.buildWalls();
    this.buildThings();
    this.depths?.build(this.d, this.revealed, this.lamps, this.ground);
  }

  /** Walls beside water count as wet, so that it runs right up to them. */
  private isWet(tx: number, ty: number): boolean {
    const t = tileAt(this.d, tx, ty);
    if (t !== Tile.Wall) return t === Tile.Water;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(this.d, tx + dx, ty + dy) === Tile.Water) return true;
    return false;
  }

  private buildWater(): void {
    const { width: w, height: h } = this.d;
    const px = this.wetMap.image.data as Uint8Array;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.fill(this.isWet(x, y) ? 255 : 0, (y * w + x) * 4, (y * w + x) * 4 + 4);
    this.wetMap.needsUpdate = true;
  }

  private buildGround(): void {
    const { d } = this;
    for (const m of [...this.ground.children] as THREE.Mesh[]) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    interface Sheet {
      pos: number[];
      tone: number[];
      idx: number[];
      corners?: number[];
      inside?: number[];
    }
    const sheets: Record<string, Sheet> = {};
    const quad = (name: string, x: number, y: number, h: number, tone: number[], corners?: number[]) => {
      const s = (sheets[name] ??= { pos: [], tone: [], idx: [], ...(corners ? { corners: [], inside: [] } : {}) });
      const n = s.pos.length / 3;
      s.pos.push(x, h, y, x + 1, h, y, x, h, y + 1, x + 1, h, y + 1);
      for (const t of tone) s.tone.push(t, t, t);
      s.idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
      if (corners) {
        for (let i = 0; i < 4; i++) s.corners!.push(...corners);
        s.inside!.push(0, 0, 1, 0, 0, 1, 1, 1);
      }
    };
    /** The mean of what the four tiles round a corner say; undefined for those that have no say. */
    const round = (x: number, y: number, say: (tx: number, ty: number) => number | undefined): number[] =>
      [
        [x, y],
        [x + 1, y],
        [x, y + 1],
        [x + 1, y + 1],
      ].map(([cx, cy]) => {
        let sum = 0;
        let n = 0;
        for (const [tx, ty] of [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ]) {
          const v = say(tx, ty);
          if (v === undefined) continue;
          sum += v;
          n++;
        }
        return n ? sum / n : 0;
      });
    // The dark of the wood: from the open road into the trees, and from the trees into nothing
    const bright = (tx: number, ty: number) => {
      const t = tileAt(d, tx, ty);
      return t === Tile.Wall ? undefined : t === Tile.Void ? 0 : t === Tile.Forest ? 0.42 : 1;
    };
    const earthy = (tx: number, ty: number) => {
      const t = tileAt(d, tx, ty);
      return isGround(t) ? (floorName(t) === 'earth' && t !== Tile.Water ? 1 : 0) : undefined;
    };
    /** Under water lies whatever floor is nearest. */
    const under = (tx: number, ty: number): FloorName => {
      const t = tileAt(d, tx, ty);
      if (t !== Tile.Water) return floorName(t);
      for (let r = 1; r < 5; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const n = tileAt(d, tx + dx, ty + dy);
            if (isFloorTile(n) && n !== Tile.Water) return floorName(n);
          }
        }
      }
      return 'flagstone';
    };
    /** How deep in the rock a wall lies: its top grows dark, and then it is simply night. */
    const buried = new Float32Array(d.width * d.height).fill(3);
    for (let ty = 0; ty < d.height; ty++) {
      for (let tx = 0; tx < d.width; tx++) {
        if (isGround(tileAt(d, tx, ty))) {
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const [x, y] = [tx + dx, ty + dy];
              if (x < 0 || y < 0 || x >= d.width || y >= d.height) continue;
              const at = y * d.width + x;
              buried[at] = Math.min(buried[at], Math.max(Math.abs(dx), Math.abs(dy)));
            }
          }
        }
      }
    }
    const depth = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= d.width || ty >= d.height ? 0 : [1, 1, 0.45, 0.07][buried[ty * d.width + tx]]);
    for (let ty = 0; ty < d.height; ty++) {
      for (let tx = 0; tx < d.width; tx++) {
        const t = tileAt(d, tx, ty);
        if (isGround(t)) {
          const tone = t === Tile.Earth || t === Tile.Forest ? round(tx, ty, bright) : [1, 1, 1, 1];
          const name = under(tx, ty);
          quad(name, tx, ty, 0, tone);
          if (name !== 'earth') {
            const c = round(tx, ty, earthy);
            if (c.some((v) => v > 0)) quad('over', tx, ty, 0.004, [1, 1, 1, 1], c);
          }
          let shore = false;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) shore ||= tileAt(d, tx + dx, ty + dy) === Tile.Water;
          if (shore) quad('water', tx, ty, 0.10, [1, 1, 1, 1]);
        } else if (t === Tile.Wall) {
          const tone = round(tx, ty, (x, y) => (isGround(tileAt(d, x, y)) ? undefined : depth(x, y)));
          quad('cap', tx, ty, heightOf(d, tx, ty), tone.map((v) => v * 0.9));
        }
      }
    }
    for (const [name, s] of Object.entries(sheets)) {
      const g = new THREE.BufferGeometry();
      const n = s.pos.length / 3;
      const uv = new Float32Array(n * 2);
      const normal = new Float32Array(n * 3);
      const wide = name === 'cap' ? 4 : 8;
      for (let i = 0; i < n; i++) {
        uv[i * 2] = s.pos[i * 3] / wide;
        uv[i * 2 + 1] = -s.pos[i * 3 + 2] / wide;
        normal[i * 3 + 1] = 1;
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(s.tone, 3));
      if (s.corners) {
        g.setAttribute('corners', new THREE.Float32BufferAttribute(s.corners, 4));
        g.setAttribute('inside', new THREE.Float32BufferAttribute(s.inside!, 2));
      }
      g.setIndex(s.idx);
      const mesh = new THREE.Mesh(g, this.made[name]);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = name === 'over' ? 1 : name === 'water' ? 3 : 0;
      mesh.name = name;
      this.ground.add(mesh);
    }
  }

  private buildWalls(): void {
    const { d, walls } = this;
    walls.clear();
    const m = new THREE.Matrix4();
    const put = (part: string, x: number, h: number, y: number, turn: number) => walls.add(part, m.makeRotationY(turn).setPosition(x, h, y));
    const Q = Math.PI / 2;
    for (let ty = 0; ty < d.height; ty++) {
      for (let tx = 0; tx < d.width; tx++) {
        const h = heightOf(d, tx, ty);
        if (!h) continue;
        const lower = (dx: number, dy: number) => {
          const t = tileAt(d, tx + dx, ty + dy);
          return t !== Tile.Void && heightOf(d, tx + dx, ty + dy) < h;
        };
        const [n, e, s, w] = [lower(0, -1), lower(1, 0), lower(0, 1), lower(-1, 0)];
        if (!(n || e || s || w)) continue;
        // Where it has cracked it is a piece of its own: see fixtures.ts
        const weak = this.whole.barriers.some((b) => b.kind === 'cracked' && tx >= b.x0 && tx <= b.x1 && ty >= b.y0 && ty <= b.y1);
        const kind = h === LOW ? 'low' : h === MID ? 'mid' : 'full';
        if (s && !weak) put(`${kind}${mod(tx, 8)}`, tx, 0, ty + 1, 0);
        if (e) put(`${kind}${mod(-ty - 1, 8)}`, tx + 1, 0, ty + 1, Q);
        if (w) put(`${kind}${mod(ty, 8)}`, tx, 0, ty, -Q);
        if (s && e) put(`${kind}_east`, tx + 1, 0, ty + 1, 0);
        if (s && w) put(`${kind}_west`, tx, 0, ty + 1, 0);
        // The stones on top: those along the sides a hair lower, where they meet the others
        if (s) put(`cope${mod(tx, 8)}`, tx, h, ty + 1, 0);
        if (n) put(`cope${mod(-tx - 1, 8)}`, tx + 1, h - 0.002, ty, Math.PI);
        if (e) put(`cope${mod(-ty - 1, 8)}`, tx + 1, h - 0.005, ty + 1, Q);
        if (w) put(`cope${mod(ty, 8)}`, tx, h - 0.005, ty, -Q);
        if (s && e) put('corner', tx + 1, h, ty + 1, 0);
        if (s && w) put('corner', tx, h, ty + 1, -Q);
        if (n && w) put('corner', tx, h, ty, Math.PI);
        if (n && e) put('corner', tx + 1, h, ty, Q);
      }
    }
  }

  /** Everything that stands still, and what burns. */
  private buildThings(): void {
    const { whole, crowds } = this;
    for (const c of Object.values(crowds)) c.clear();
    this.lamps.length = this.fires.length = 0;
    const at = new THREE.Matrix4();
    const put = (sheet: keyof Level['crowds'], part: string, x: number, h: number, y: number, turn = 0, size = 1, tone = 1) =>
      crowds[sheet].add(part, at.makeRotationY(turn).scale(new THREE.Vector3(size, size, size)).setPosition(x, h, y), tone);
    const hidden = (x: number, y: number) => !this.revealed && inSecret(whole, x, y);
    const light = (kind: keyof typeof BURNS, x: number, y: number): number => {
      const b = BURNS[kind];
      this.lamps.push({ x, y, h: b.h, reach: b.reach, colour: b.colour.map((c) => c * b.watts * PER_WATT) as [number, number, number] });
      return this.lamps.length - 1;
    };
    const near = (kind: string, x: number, y: number) => whole.lights.some((l) => l.kind === kind && Math.hypot(l.x - x, l.y - y) < 0.8);
    this.standing.clear();
    for (const [index, p] of whole.props.entries()) {
      if (this.depths && (p.kind === 'throne' || p.kind === 'pillar')) continue;
      const look = LOOKS[p.kind];
      if (!look || hidden(p.x, p.y) || this.smashed.has(index)) continue;
      const pick = hash(p.x, p.y, 3);
      const turn = look.turn === 'any' ? pick * Math.PI * 2 : look.turn === 'little' ? (pick - 0.5) * 0.22 : 0;
      const parts = this.kit.sheets[look.sheet].parts;
      const part = look.part ?? (parts[`${p.kind}${p.variant}`] ? `${p.kind}${p.variant}` : `${p.kind}0`);
      // The mine also scatters loose chains. Only shackles on a full wall can hang upright.
      if (this.depths && p.kind === 'chains') {
        const tx = Math.floor(p.x), face = Math.round(p.y);
        if (Math.abs(p.y - face) > 0.1 || heightOf(this.d, tx, face - 1) !== WALL_TOP) {
          // Lay the same mesh down around its midpoint (1.08 m up the wall), still in the hall batch.
          at.makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, pick * Math.PI * 2, 0, 'YXZ'))
            .scale(new THREE.Vector3(1, 1, 0.45)).setPosition(p.x, 0.006, p.y)
            .multiply(new THREE.Matrix4().makeTranslation(0, -1.08, 0));
          crowds.hall.add(part, at);
          continue;
        }
      }
      // What hangs on a wall hangs on its face
      const y = p.kind === 'banner' || p.kind === 'chains' ? Math.round(p.y) + 0.06 : p.y;
      const copy = put(look.sheet, part, p.x, 0, y, turn, look.scale);
      if (p.kind === 'barrel' || p.kind === 'crate') this.standing.set(index, copy);
      if (p.kind === 'lantern') {
        // The lamp hangs clear of its post, from the hook at the end of the arm.
        const [x, z] = [p.x + Math.cos(turn) * 0.305, p.y - Math.sin(turn) * 0.305];
        put('ship', 'lamp', x, 1.34, z, turn);
        this.fires.push({ x, y: z, h: 1.04, size: 0.14, light: -1, secret: false });
      }
      if (p.kind === 'brazier') {
        const l = near('brazier', p.x, p.y) ? light('brazier', p.x, p.y) : -1;
        this.fires.push({ x: p.x, y: p.y, h: 0.78, size: 0.95, light: l, secret: false });
      }
      if (p.kind === 'campfire') {
        const l = near('campfire', p.x, p.y) ? light('campfire', p.x, p.y) : -1;
        for (const [dx, dy, s] of [
          [-0.13, 0.02, 0.62],
          [0.11, 0.06, 0.8],
          [0.02, -0.1, 0.7],
        ]) this.fires.push({ x: p.x + dx, y: p.y + dy, h: 0.08, size: s, light: l, secret: false });
      }
    }
    for (const l of whole.lights) {
      if (hidden(l.x, l.y)) continue;
      if (l.kind === 'torch') {
        const face = Math.floor(l.y);
        put('hall', 'sconce', l.x, 0, face + 0.05);
        const i = light('torch', l.x, face + 0.42);
        this.fires.push({ x: l.x, y: face + 0.272, h: 1.62, size: 0.62, light: i, secret: false });
      } else if (l.kind === 'lantern' || l.kind === 'moon') light(l.kind, l.x, l.y);
    }
    // The wood: thick away from the road, thinner where crowns would cover it.
    const { d } = this;
    for (let ty = 0; ty < d.height; ty++) {
      for (let tx = 0; tx < d.width; tx++) {
        if (tileAt(d, tx, ty) !== Tile.Forest) continue;
        let shading = 0;
        for (let dy = 1; dy <= 4 && !shading; dy++) if (isFloor(d, tx - 1, ty - dy) || isFloor(d, tx, ty - dy) || isFloor(d, tx + 1, ty - dy)) shading = dy;
        const pick = hash(tx, ty, 1);
        const x = tx + 0.5 + (hash(tx, ty, 2) - 0.5) * 0.7;
        const y = ty + 0.5 + (hash(tx, ty, 3) - 0.5) * 0.7;
        const turn = hash(tx, ty, 7) * Math.PI * 2;
        if (shading && shading < 4) {
          if (pick < 0.07) put('wild', `rock${pick < 0.035 ? 0 : 1}`, x, 0, y, turn, 0.7, 0.8);
          continue;
        }
        if (pick > 0.5) continue;
        const kind = hash(tx, ty, 4);
        put('wild', kind > 0.96 ? 'deadtree0' : `pine${Math.floor(kind * 3.1) % 3}`, x, 0, y, turn, 0.85 + hash(tx, ty, 5) * 0.3, 0.6 + hash(tx, ty, 6) * 0.35);
      }
    }
  }

  /** What stands in the way of the light. */
  blocks(): Block[] {
    const out: Block[] = [];
    for (const p of this.whole.props) {
      if (!this.revealed && inSecret(this.whole, p.x, p.y)) continue;
      for (const b of LOOKS[p.kind]?.block ?? []) out.push({ x: p.x, y: p.y, ...b });
    }
    return out;
  }

  /** Takes away what has been broken. */
  smash(broken: readonly number[]): void {
    if (broken.length === this.smashed.size) return;
    this.smashed = new Set(broken);
    for (const i of broken) this.standing.get(i)?.matrix.makeScale(0, 0, 0).setPosition(this.whole.props[i].x, 0, this.whole.props[i].y);
    for (const c of Object.values(this.crowds)) c.stir();
  }

  /** Shows what lies behind the cracked walls. */
  reveal(on: boolean): void {
    if (on === this.revealed) return;
    this.revealed = on;
    this.d = on || !this.whole.veiled ? this.whole : { ...this.whole, tiles: this.whole.veiled };
    this.build();
  }

  update(v: View, castle = false): void {
    this.depths?.update(v);
    // The keep supplies its own full-height masonry instead of the cutaway walls.
    this.walls.group.visible = !castle;
    const cap = this.ground.getObjectByName('cap');
    if (cap) cap.visible = !castle;
    if (!castle) this.walls.show(v);
    for (const c of Object.values(this.crowds)) c.show(v);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.depths?.dispose();
    this.walls.dispose();
    for (const c of Object.values(this.crowds)) c.dispose();
    for (const m of this.ground.children as THREE.Mesh[]) m.geometry.dispose();
    for (const m of Object.values(this.made)) m.dispose();
    this.wetMap.dispose();
  }
}