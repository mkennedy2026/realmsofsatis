/**
 * Names each file of public/assets after what is in it, in the build: knight-0.webp becomes
 * knight-0-1a2b3c4d.webp. Browsers keep pictures for a while, and under one name they would
 * show an old one with a new version of the game. A new name cannot be mistaken for the old.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export interface Stamped {
  from: string;
  to: string;
  data: Uint8Array | string;
}

interface Atlas {
  textures: { image: string }[];
}

function stamp(from: string, data: Uint8Array | string): Stamped {
  const mark = createHash('sha256').update(data).digest('hex').slice(0, 8);
  return { from, to: from.replace(/(\.\w+)$/, `-${mark}$1`), data };
}

export function stampAll(files: { name: string; data: Uint8Array }[]): Stamped[] {
  const isAtlas = (name: string) => name.endsWith('.json');
  const pictures = files.filter((f) => !isAtlas(f.name)).map((f) => stamp(f.name, f.data));
  const names = new Map(pictures.map((p) => [p.from, p.to]));
  // An atlas says which pictures it is for, so a new picture gives it a new name too, and neither is ever used with an old one of the other.
  const atlases = files.filter((f) => isAtlas(f.name)).map((f) => {
    const atlas = JSON.parse(new TextDecoder().decode(f.data)) as Atlas;
    for (const t of atlas.textures) {
      const to = names.get(t.image);
      if (!to) throw new Error(`${f.name} wants ${t.image}, which is not there`);
      t.image = to;
    }
    return stamp(f.name, JSON.stringify(atlas));
  });
  return [...pictures, ...atlases];
}

export const readAssets = (folder: string): { name: string; data: Uint8Array }[] => readdirSync(folder).map((name) => ({ name, data: readFileSync(join(folder, name)) }));

/** Tells the game the new names (see src/client/assets.ts) and renames the files once they are written. */
export function stampAssets(): Plugin {
  let files: Stamped[] = [];
  let out = '';
  return {
    name: 'stamp-assets',
    apply: 'build',
    config: ({ root = process.cwd() }) => {
      files = stampAll(readAssets(join(root, 'public', 'assets')));
      return { define: { __STAMPED__: JSON.stringify(Object.fromEntries(files.map((f) => [f.from, f.to]))) } };
    },
    configResolved: ({ root, build }) => {
      out = join(root, build.outDir, 'assets');
    },
    closeBundle: () => {
      for (const f of files) {
        writeFileSync(join(out, f.to), f.data);
        rmSync(join(out, f.from));
      }
    },
  };
}
