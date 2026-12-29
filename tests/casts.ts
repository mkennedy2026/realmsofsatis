/** Baked figures straight from public/assets, for tests that have no browser to fetch them with. Pictures are left blank. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { type Cast, type CastId, type Meta, assemble, enlist } from '../src/client/world/cast';
import { type Model, type Part, unpack } from '../src/client/world/load';

export function modelFrom<T>(name: string): Model<T> {
  const { parts, data, ...meta } = JSON.parse(readFileSync(`public/assets/${name}.json`, 'utf8')) as { parts: Record<string, Part>; data: string };
  const bytes = new Uint8Array(Buffer.from(data, 'base64'));
  const made = new Map<string, THREE.BufferGeometry>();
  return {
    parts,
    meta: meta as T,
    geometry(part) {
      if (!parts[part]) throw new Error(`${name} has no ${part}`);
      if (!made.has(part)) made.set(part, unpack(bytes.buffer as ArrayBuffer, parts[part]));
      return made.get(part)!;
    },
  };
}

/** Puts these where WorldView looks for whoever has been fetched. */
export function castFromDisk(...names: CastId[]): Cast[] {
  return names.map((name) => {
    const blank = new THREE.Texture();
    const skin = { map: blank, normalMap: blank, detail: blank };
    const c = assemble(name, modelFrom<Meta>(name), skin, skin, blank);
    enlist(c);
    return c;
  });
}
