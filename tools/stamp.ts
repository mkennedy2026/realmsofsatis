/**
 * Names each file of public/assets after what is in it, in the build: knight.json becomes
 * knight-1a2b3c4d.json. Browsers keep pictures for a while, and under one name they would
 * show an old one with a new version of the game. A new name cannot be mistaken for the old.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export interface Stamped {
  from: string;
  to: string;
  data: Uint8Array;
}

export function stampAll(files: { name: string; data: Uint8Array }[]): Stamped[] {
  // No file asks for another by name, so each one's name depends only on what is in it.
  return files.map((f) => {
    const mark = createHash('sha256').update(f.data).digest('hex').slice(0, 8);
    return { from: f.name, to: f.name.replace(/(\.\w+)$/, `-${mark}$1`), data: f.data };
  });
}

/** Every file in a folder and in the folders inside it, by its name from there: knight.json, audio/click-1.mp3. */
export const readAssets = (folder: string): { name: string; data: Uint8Array }[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? readAssets(join(folder, f.name)).map((a) => ({ ...a, name: `${f.name}/${a.name}` })) : [{ name: f.name, data: readFileSync(join(folder, f.name)) }],
  );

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
      out = resolve(root, build.outDir, 'assets');
    },
    closeBundle: () => {
      for (const f of files) {
        writeFileSync(join(out, f.to), f.data);
        rmSync(join(out, f.from));
      }
    },
  };
}
