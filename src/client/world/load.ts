/** Fetches the models and their pictures. tools/art/bake.py says how they are packed. */
import { BufferAttribute, BufferGeometry, ImageLoader, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { ASSETS, assetName } from '../assets';

type Kind = 'pos' | 'nor' | 'uv' | 'bone' | 'idx' | 'dye';
export type Part = { n: number; lo: number[]; size: number[] } & Partial<Record<Kind, [offset: number, type: string, count: number]>> & Record<string, unknown>;
export interface Model<T> {
  parts: Record<string, Part>;
  meta: T;
  geometry(part: string): BufferGeometry;
}

const ARRAYS = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, u4: Uint32Array } as const;

/** Phones have less room for pictures and slower ways to fetch them. */
export const small = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

let begun = 0;
let done = 0;
let tell: (share: number) => void = () => {};
/** Calls back with how much of everything asked for so far has come. */
export function watch(fn: (share: number) => void): void {
  tell = fn;
}
async function counted<T>(p: Promise<T>): Promise<T> {
  begun++;
  try {
    return await p;
  } finally {
    // An optional pack that fails is also finished; it cannot hold the loading bar back.
    done++;
    tell(done / begun);
  }
}

/** One more try after a moment: phones lose a file now and then. */
async function stubborn<T>(get: () => Promise<T>, retries = 3): Promise<T> {
  for (let left = retries; ; left--) {
    try {
      return await get();
    } catch (e) {
      if (left <= 0) throw e;
      await new Promise((r) => setTimeout(r, 400 * (4 - left)));
    }
  }
}

export function unpack(data: ArrayBuffer, p: Part): BufferGeometry {
  const read = (k: Kind) => {
    const [at, type, n] = p[k]!;
    return new ARRAYS[type as keyof typeof ARRAYS](data, at, n);
  };
  const g = new BufferGeometry();
  const raw = read('pos');
  const pos = new Float32Array(p.n * 3);
  for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = p.lo[k] + (raw[i * 4 + k] / 65535) * p.size[k];
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(read('nor'), 4, true));
  g.setAttribute('uv', new BufferAttribute(read('uv'), 2, true));
  // Which of it is cloth that takes the wearer's colour
  if (p.dye) g.setAttribute('dyed', new BufferAttribute(read('dye'), 1, true));
  // A weapon's part only names its bone
  if (Array.isArray(p.bone)) {
    const bone = read('bone');
    const index = new Uint8Array(p.n * 4);
    const weight = new Uint8Array(p.n * 4);
    for (let i = 0; i < p.n; i++) {
      index[i * 4] = bone[i];
      weight[i * 4] = 255;
    }
    g.setAttribute('skinIndex', new BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true));
  }
  g.setIndex(new BufferAttribute(read('idx') as Uint16Array, 1));
  return g;
}

const models = new Map<string, Promise<Model<unknown>>>();
export function model<T = Record<string, unknown>>(name: string, retries = 3): Promise<Model<T>> {
  let p = models.get(name);
  if (!p) {
    p = counted(
      stubborn(async () => {
        const r = await fetch(ASSETS + assetName(`${name}.json`));
        if (!r.ok) throw new Error(`${name}: ${r.status}`);
        const { parts, data, ...meta } = (await r.json()) as { parts: Record<string, Part>; data: string };
        const text = atob(data);
        const bytes = new Uint8Array(text.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
        const made = new Map<string, BufferGeometry>();
        return {
          parts,
          meta,
          geometry(part: string) {
            let g = made.get(part);
            if (!g) {
              if (!parts[part]) throw new Error(`${name} has no ${part}`);
              made.set(part, (g = unpack(bytes.buffer, parts[part])));
            }
            return g;
          },
        };
      }, retries),
    );
    models.set(name, p);
  }
  return p as Promise<Model<T>>;
}

const pictures = new Map<string, Promise<Texture>>();
/** colour: what is seen, not numbers. tiles: goes on for ever. */
export function picture(name: string, { colour = false, tiles = false, sharp = 4, retries = 3 } = {}): Promise<Texture> {
  let p = pictures.get(name);
  if (!p) {
    p = counted(
      stubborn(async () => {
        const image = await new ImageLoader().loadAsync(ASSETS + assetName(`${name}.webp`));
        let from: HTMLImageElement | HTMLCanvasElement = image;
        if (small && image.width > 512) {
          from = document.createElement('canvas');
          from.width = image.width / 2;
          from.height = image.height / 2;
          from.getContext('2d')!.drawImage(image, 0, 0, from.width, from.height);
        }
        const t = new Texture(from);
        t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
        if (tiles) t.wrapS = t.wrapT = RepeatWrapping;
        t.anisotropy = small ? Math.min(4, sharp) : sharp;
        t.needsUpdate = true;
        return t;
      }, retries),
    );
    pictures.set(name, p);
  }
  return p;
}

export interface Skin {
  map: Texture;
  normalMap: Texture;
  /** red: what gives light, or for a floor its height. green: roughness. blue: metal. */
  detail: Texture;
}
export async function skin(name: string, more: { tiles?: boolean; sharp?: number; retries?: number } = {}): Promise<Skin> {
  const [map, normalMap, detail] = await Promise.all([picture(`${name}_c`, { colour: true, ...more }), picture(`${name}_n`, more), picture(`${name}_r`, more)]);
  return { map, normalMap, detail };
}
