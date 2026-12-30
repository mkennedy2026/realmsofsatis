/** The figures as they were made: their shapes, what they are clad in, their poses, and what they can hold. Each is fetched once. */
import * as THREE from 'three';
import type { ClassId, EnemyTypeId } from '../../sim/types';
import { HERO_MODEL_CLASSES } from '../assets';
import type { Walk } from './gait';
import { type Model, type Skin, model, skin } from './load';
import { AT, type ClothShape, type Pose, type Raw, type RigShape, toPose } from './rig';
import { lit } from './shade';

export type CastId = ClassId | EnemyTypeId | 'trader' | 'smith' | 'sergeant' | 'hermit';

type Joints = Record<string, [parent: string | null, x: number, y: number, z: number]>;
export interface Meta {
  joints?: Joints;
  bones: string[];
  clips: Record<string, (Raw | number)[]>;
  /** Other ways to make the same blow, of the same length. */
  alts: Record<string, Raw[][]>;
  gait: Record<string, Walk>;
  base: Raw;
  /** For those who come apart: where every bone lies, picture by picture. */
  fall: number[][];
  rig: RigShape;
  scale: number;
  flask: string;
  cloth: ClothShape[];
  /** How bright the cloth on its body was painted, on average: what a dye is measured against. */
  dyeFrom?: number;
}

export interface Cast {
  joints?: Joints;
  name: CastId;
  body: THREE.BufferGeometry;
  low: THREE.BufferGeometry;
  skin: Skin;
  head?: HeroHead;
  cloth: Skin | null;
  /** The weave of each cloth; its points are worked out anew all the time. */
  weave: THREE.BufferGeometry[];
  bones: string[];
  clips: Record<string, Pose[]>;
  alts: Record<string, Pose[][]>;
  gait: Record<string, Walk>;
  /** How it holds itself while it walks: the walk without the walking. */
  carriage: Record<string, Pose>;
  fall: number[][];
  rig: RigShape;
  scale: number;
  cloths: ClothShape[];
  /** What part of its weapon cuts the air, along the bone that holds it. */
  edge: [number, number];
  env: THREE.Texture;
  dyeFrom?: number;
}

export interface HeroHead {
  model: Model<unknown>;
  skin: Skin;
}

/** What someone wears down in the fight, and what they shine with: shared by a figure and all it holds. */
export interface Glaze {
  /** How much of it is left out, 0..1: for those who fade away. */
  thin: { value: number };
  /** The light along its edge. */
  aura: { value: THREE.Color };
  /** How hard the fire in it burns, against how it was painted. */
  heat?: { value: number };
}

const GLAZE_PARS = /* glsl */ `
uniform float thin; uniform vec3 aura; uniform float heat;`;
const THIN = /* glsl */ `
	if ( thin > 0.01 ) { ivec2 q = ivec2( gl_FragCoord.xy ) & 3; int k = q.x ^ q.y; float m = float( ( ( k & 1 ) << 3 ) | ( ( q.x & 1 ) << 2 ) | ( k & 2 ) | ( ( q.x & 2 ) >> 1 ) ) / 16.0 + 0.03; if ( m < thin ) discard; }`;
const RIM = /* glsl */ `
	{ float rim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ); totalEmissiveRadiance += aura * ( rim * rim * rim ); }`;

/** Skin, steel or wool, as it was painted. */
export function clad(s: Skin, env: THREE.Texture, g: Glaze, studio = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.detail, metalnessMap: s.detail, roughness: 1, metalness: 1, envMap: env, envMapIntensity: studio ? 0.75 : 1.5 });
  return studio ? material : lit(material, {
    off: 0.13,
    glows: true,
    shines: true,
    uniforms: { thin: g.thin, aura: g.aura, heat: g.heat ?? { value: 1 } },
    fragment: (f) =>
      f
        .replace('varying vec3 vAt;', `varying vec3 vAt;${GLAZE_PARS}`)
        .replace('texelRoughness.r * 8.0', 'texelRoughness.r * 8.0 * heat')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${THIN}`)
        .replace('#include <lights_physical_fragment>', `${RIM}\n#include <lights_physical_fragment>`),
    key: 'figure',
  });
}

/** How it stands while it walks, taken back out of the pictures of its walk: the mean of them, less the lean. */
function carriageOf(poses: Pose[], walk: Walk): Pose {
  const out = new Float32Array(poses[0].length);
  for (const p of poses) for (let i = 0; i < out.length; i++) out[i] += p[i] / poses.length;
  const lean = walk.lean ?? 9;
  out[AT.chest_pitch] -= lean;
  out[AT.head_pitch] += lean * 0.7;
  out[AT.wind] = 0;
  return out;
}

/** The far end of whatever is on a bone, along it. */
function endOf(g: THREE.BufferGeometry, bone: number): number {
  const pos = g.attributes.position;
  const index = g.attributes.skinIndex;
  let far = 0;
  for (let i = 0; i < pos.count; i++) if (index.getX(i) === bone) far = Math.max(far, pos.getZ(i));
  return far;
}

/** Portraits use the same packed assets, but must not register their studio environment in the world. */
export async function loadCast(name: CastId, env: THREE.Texture): Promise<Cast> {
  const enabled = HERO_MODEL_CLASSES.some(id => id === name);
  const head = enabled
    ? model(`${name}_head`).then(async model => ({ model, skin: await skin(`${name}_head`, { sharp: 8 }) })).catch(() => undefined)
    : undefined;
  const m = await model<Meta>(name);
  const [own, cloth, topper] = await Promise.all([skin(name, { sharp: 8 }), m.meta.cloth?.length ? skin(`${name}_cloth`) : null, head]);
  return assemble(name, m, own, cloth, env, topper);
}

/** A figure from what was fetched for it. */
export function assemble(name: CastId, m: Model<Meta>, own: Skin, cloth: Skin | null, env: THREE.Texture, head?: HeroHead): Cast {
  const { meta } = m;
  const cloths = meta.cloth ?? [];
  const poses = (ps: (Raw | number)[]) => ps.filter((p): p is Raw => typeof p !== 'number').map((p) => toPose(p, meta.base));
  const clips = Object.fromEntries(Object.entries(meta.clips ?? {}).map(([k, ps]) => [k, poses(ps)]));
  const weave = cloths.map((d, k) => {
    const g = new THREE.BufferGeometry();
    const row = d.nu + 1;
    const uv = new Float32Array(row * (d.nv + 1) * 2);
    const idx: number[] = [];
    const pad = 0.012;
    for (let j = 0; j <= d.nv; j++) for (let i = 0; i <= d.nu; i++) uv.set([(k + pad + (i / d.nu) * (1 - 2 * pad)) / cloths.length, pad + (j / d.nv) * (1 - 2 * pad)], (j * row + i) * 2);
    for (let j = 0; j < d.nv; j++) {
      for (let i = 0; i < d.nu; i++) {
        if (d.split && j > d.nv * 0.25 && (i === 0 || i === d.nu - 1)) continue;
        const a = j * row + i;
        idx.push(a, a + 1, a + row + 1, a, a + row + 1, a + row);
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  });
  const body = m.geometry('body');
  const tip = body.attributes.skinIndex ? endOf(body, meta.bones.indexOf('weapon')) : 0;
  const at = meta.bones.indexOf('head');
  // These are rigid, bone-local parts. Verify their indices before attaching directly to the named joint.
  if (head && at >= 0 && head.model.parts.face && head.model.parts.eyes) {
    for (const part of Object.keys(head.model.parts)) {
      const g = head.model.geometry(part);
      const index = g.attributes.skinIndex;
      if (!index || index.count !== g.attributes.position.count) throw new Error(`${name}_head: ${part} has no bone indices`);
      for (let i = 0; i < index.count; i++) {
        if (index.getX(i) !== at) throw new Error(`${name}_head: ${part} is not bound to the existing head bone (${at})`);
      }
    }
  } else head = undefined;
  return {
    dyeFrom: meta.dyeFrom,
    name,
    body,
    low: m.geometry('low'),
    skin: own,
    head,
    cloth,
    weave,
    bones: meta.bones,
    joints: meta.joints,
    clips,
    alts: Object.fromEntries(Object.entries(meta.alts ?? {}).map(([k, sets]) => [k, sets.map(poses)])),
    gait: meta.gait ?? {},
    carriage: Object.fromEntries(Object.entries(meta.gait ?? {}).map(([k, w]) => [k, carriageOf(clips[k], w)])),
    fall: meta.fall ?? [],
    rig: meta.rig,
    scale: meta.scale,
    cloths,
    edge: tip > 0.3 ? [tip * 0.42, tip] : [0, 0],
    env,
  };
}

const casts = new Map<CastId, Promise<Cast>>();
const here = new Map<CastId, Cast>();
export function cast(name: CastId, env: THREE.Texture): Promise<Cast> {
  let p = casts.get(name);
  if (!p) {
    p = loadCast(name, env).then((c) => {
      here.set(name, c);
      return c;
    });
    // Asked for again, it is tried again.
    p.catch(() => casts.delete(name));
    casts.set(name, p);
  }
  return p;
}
/** Has a figure stand ready that did not come over the wire. */
export const enlist = (c: Cast): void => void here.set(c.name, c);
/** The figure, if it has come. */
export const present = (name: CastId): Cast | undefined => here.get(name);

/** All that can be held. */
export interface Arms {
  model: Model<{ bows: Record<string, { tall: number; curl: number }> }>;
  skin: Skin;
  env: THREE.Texture;
}
export async function loadArms(env: THREE.Texture): Promise<Arms> {
  const [m, s] = await Promise.all([model<{ bows: Record<string, { tall: number; curl: number }> }>('arms'), skin('arms', { sharp: 8 })]);
  return { model: m, skin: s, env };
}