/** The names files get in a build. */
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { readAssets, stampAll } from '../tools/stamp';

// Reads the whole of the art from disk, which takes a busy machine a while.
vi.setConfig({ testTimeout: 60_000 });

const text = (s: string) => new TextEncoder().encode(s);
const names = (files: Parameters<typeof stampAll>[0]) => Object.fromEntries(stampAll(files).map((f) => [f.from, f.to]));

describe('stamping', () => {
  const files = [
    { name: 'knight.json', data: text('a knight') },
    { name: 'arms.webp', data: text('arms') },
  ];

  it('names a file after what is in it', () => {
    const before = names(files);
    expect(before['arms.webp']).toMatch(/^arms-[0-9a-f]{8}\.webp$/);
    expect(names(files)).toEqual(before);
    const after = names([{ ...files[0], data: text('another knight') }, files[1]]);
    expect(after['knight.json']).not.toBe(before['knight.json']);
    expect(after['arms.webp']).toBe(before['arms.webp']);
  });

  it('looks into folders, and keeps a file in the one it was in', () => {
    const inside = readAssets(fileURLToPath(new URL('../public/assets', import.meta.url))).filter((f) => f.name.startsWith('audio/'));
    expect(inside.length).toBeGreaterThan(100);
    for (const f of stampAll(inside)) expect(f.to).toMatch(/^audio\/[^/\\]+-[0-9a-f]{8}\.\w+$/);
  });

  it('works on the real ones: every name is new and different', () => {
    const all = stampAll(readAssets(fileURLToPath(new URL('../public/assets', import.meta.url))));
    expect(new Set(all.map((f) => f.to)).size).toBe(all.length);
    for (const f of all) expect(f.to).not.toBe(f.from);
  });
});
