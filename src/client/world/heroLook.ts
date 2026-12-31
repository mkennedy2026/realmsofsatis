/** A hero's individual head and dyes. Packed geometries and atlas textures are shared, never edited. */
import * as THREE from 'three';
import { defaultLook, LOOK_KEYS, LOOKS, type Look } from '../../meta/characters';
import type { ClassId } from '../../sim/types';
import type { HeroHead } from './cast';
import type { Skin } from './load';

const HAIR = 0.055;
const SKIN = 0.34;
export const CLOTH_DYE = 0.09;

/** Change the pigment, not the baked texture detail. Neutral choices run the exact original shader math. */
export function dye(material: THREE.MeshStandardMaterial, reference: number, preserveMetal = false, marked = false): (colour?: string) => void {
  const enabled = { value: 0 };
  const pigment = { value: new THREE.Color(0xffffff) };
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.heroDye = enabled;
    shader.uniforms.heroPigment = pigment;
    // Where only some of a mesh is cloth, its vertices say which.
    if (marked) shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float dyed;\nvarying float vDyed;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDyed = dyed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float heroDye; uniform vec3 heroPigment;${marked ? ' varying float vDyed;' : ''}`)
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', `
        float grain = pow(max(dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.001) / ${reference.toFixed(3)}, 0.75);
        float amount = heroDye${marked ? ' * vDyed' : ''};
        ${preserveMetal ? '#ifdef USE_METALNESSMAP\namount *= 1.0 - smoothstep(0.15, 0.65, texture2D(metalnessMap, vMetalnessMapUv).b);\n#endif' : ''}
        // What is not dyed still darkens with the rest of the figure, but not towards the pigment.
        diffuseColor.rgb = mix(sampledDiffuseColor.rgb * diffuseColor.rgb / max(heroPigment, vec3(0.001)), diffuseColor.rgb * grain, amount);
        diffuseColor.a *= sampledDiffuseColor.a;`));
  };
  material.customProgramCacheKey = () => `${key} dye ${reference} ${preserveMetal} ${marked}`;
  return colour => {
    enabled.value = colour ? 1 : 0;
    material.color.set(colour ?? 0xffffff);
    pigment.value.copy(material.color);
    // What cold, fire and wear are laid over, frame by frame.
    material.userData.pigment = colour ? material.color.clone() : undefined;
  };
}

type PartName = 'face' | 'eyes' | 'brows' | 'hair' | 'beard';
type Shape = [jawWidth: number, cheekWidth: number, chin: number];
const FACES: Shape[] = [[0, 0, 0], [0.16, 0.08, 0.08], [-0.17, -0.04, 0.045], [-0.045, 0.13, -0.08]];
const FALLBACK = {
  hair: [[1, 1, 1], [0.96, 0.96, 0.55], [1.02, 1.04, 1.28], [0.99, 0.84, 1.16]],
  beard: [[1, 1, 1], [0.72, 0.86, 0.31], [1.02, 1.05, 1.13], [1.01, 0.92, 1.23]],
} as const;
const smooth = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/** Morph only below the eyes. The chin/beard uses the same head-space deformation as the skin. */
function shapeOf(source: THREE.BufferGeometry, face: THREE.Box3, [jaw, cheek, chin]: Shape): THREE.BufferGeometry {
  const geometry = source.clone();
  const pos = geometry.attributes.position;
  const normal = source.attributes.normal;
  const normals = normal && new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  const h = Math.max(face.max.z - face.min.z, 0.001);
  const scale = (t: number) => 1 + jaw * smooth(1 - t / 0.55) + cheek * smooth(1 - Math.abs(t - 0.34) / 0.26);
  const project = (t: number) => h * chin * smooth(1 - t / 0.45);
  const v = new THREE.Vector3();
  const epsilon = 0.001;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (z - face.min.z) / h;
    const sy = scale(t);
    pos.setXYZ(i, pos.getX(i) + project(t), y * sy, z);
    if (!normals) continue;
    // Inverse transpose of the deformation's Jacobian, preserving smooth baked normals at UV seams.
    const ny = normal.getY(i) / sy;
    const nx = normal.getX(i);
    const dz = (nx * (project(t + epsilon) - project(t - epsilon)) + ny * y * (scale(t + epsilon) - scale(t - epsilon))) / (2 * h * epsilon);
    v.set(nx, ny, normal.getZ(i) - dz).normalize();
    normals.setXYZ(i, v.x, v.y, v.z);
  }
  if (normals) geometry.setAttribute('normal', normals);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export class HeroLook {
  private readonly meshes: Partial<Record<PartName, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>> = {};
  private readonly dyes: Partial<Record<PartName, (colour?: string) => void>> = {};
  private readonly defaults: Look;
  private readonly face: THREE.Box3;
  private readonly owned = new Map<PartName, THREE.BufferGeometry>();
  private previous?: Look;

  constructor(
    classId: ClassId,
    private readonly head: HeroHead,
    at: THREE.Bone,
    makeMaterial: (skin: Skin) => THREE.MeshStandardMaterial,
    private readonly clothDye?: (colour?: string) => void,
    hideHair = false,
  ) {
    this.defaults = defaultLook(classId);
    this.face = new THREE.Box3().setFromBufferAttribute(head.model.geometry('face').attributes.position as THREE.BufferAttribute);
    for (const name of ['face', 'eyes', 'hair', 'beard', 'brows'] as const) {
      if (hideHair && name === 'hair') continue;
      const first = [name, `${name}1`, `${name}2`, `${name}3`].find(p => head.model.parts[p]);
      if (!first) continue;
      const material = makeMaterial(head.skin);
      if (name === 'hair' || name === 'beard' || name === 'brows') material.side = material.shadowSide = THREE.DoubleSide;
      const mesh = this.meshes[name] = new THREE.Mesh(head.model.geometry(first), material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      at.add(mesh);
      if (name !== 'eyes') this.dyes[name] = dye(material, name === 'face' ? SKIN : HAIR);
    }
  }

  set(look = this.defaults): void {
    const before = this.previous;
    if (before && LOOK_KEYS.every(key => look[key] === before[key])) return;
    this.previous = { ...look };
    const { model } = this.head;
    if (before?.face !== look.face) this.geometry('face', model.geometry('face'), look.face);
    if (before?.hair !== look.hair) this.style('hair', look.hair);
    if (before?.beard !== look.beard || before?.face !== look.face) this.style('beard', look.beard, look.face);
    this.dyes.face?.(look.skin === this.defaults.skin ? undefined : LOOKS.skin[look.skin]);
    const pigment = look.hairColour === this.defaults.hairColour ? undefined : LOOKS.hairColour[look.hairColour];
    this.dyes.hair?.(pigment);
    this.dyes.beard?.(pigment);
    this.dyes.brows?.(pigment);
    this.clothDye?.(look.cloth === this.defaults.cloth ? undefined : LOOKS.cloth[look.cloth]);
  }

  private geometry(name: PartName, source: THREE.BufferGeometry, face: number): THREE.BufferGeometry {
    this.owned.get(name)?.dispose();
    this.owned.delete(name);
    const shape = FACES[face];
    const geometry = face && shape ? shapeOf(source, this.face, shape) : source;
    if (geometry !== source) this.owned.set(name, geometry);
    this.meshes[name]!.geometry = geometry;
    return geometry;
  }

  private style(name: 'hair' | 'beard', choice: number, face = 0): void {
    const mesh = this.meshes[name];
    if (!mesh) return;
    const { model } = this.head;
    const alternate = choice !== this.defaults[name] && model.parts[`${name}${choice}`];
    const part = alternate ? `${name}${choice}` : name;
    mesh.visible = choice > 0 && !!model.parts[part];
    if (!mesh.visible) {
      const previous = this.owned.get(name);
      if (previous) {
        previous.dispose();
        this.owned.delete(name);
        mesh.geometry = model.geometry(name in model.parts ? name : Object.keys(model.parts).find(key => key.startsWith(name))!);
      }
      return;
    }
    const g = this.geometry(name, model.geometry(part), face);
    mesh.position.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    const fallback = !alternate && FALLBACK[name][choice];
    if (fallback) {
      const box = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
      const center = box.getCenter(new THREE.Vector3());
      // Scale from the hairline/upper lip rather than the bone origin down by the neck.
      const anchor = center.setZ(box.max.z);
      mesh.scale.fromArray(fallback);
      mesh.position.copy(anchor).sub(anchor.clone().multiply(mesh.scale));
    }
  }

  dispose(): void {
    for (const geometry of this.owned.values()) geometry.dispose();
    this.owned.clear();
  }
}
