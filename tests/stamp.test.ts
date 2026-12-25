/** The names pictures get in a build. */
import { describe, expect, it } from 'vitest';
import { readAssets, stampAll } from '../tools/stamp';

const text = (s: string) => new TextEncoder().encode(s);
const atlas = (...images: string[]) => text(JSON.stringify({ textures: images.map((image) => ({ image, frames: [] })) }));
const names = (files: Parameters<typeof stampAll>[0]) => Object.fromEntries(stampAll(files).map((f) => [f.from, f.to]));

describe('stamping', () => {
  const files = [
    { name: 'knight-0.webp', data: text('a sword') },
    { name: 'arms.webp', data: text('arms') },
    { name: 'knight.json', data: atlas('knight-0.webp') },
  ];

  it('names a file after what is in it', () => {
    const before = names(files);
    expect(before['arms.webp']).toMatch(/^arms-[0-9a-f]{8}\.webp$/);
    expect(names(files)).toEqual(before);
    const after = names([{ ...files[0], data: text('another sword') }, files[1], files[2]]);
    expect(after['knight-0.webp']).not.toBe(before['knight-0.webp']);
    expect(after['arms.webp']).toBe(before['arms.webp']);
    // The atlas itself is the same, but it is for another picture now.
    expect(after['knight.json']).not.toBe(before['knight.json']);
  });

  it('does not let an atlas ask for what is not there', () => {
    expect(() => stampAll([{ name: 'knight.json', data: atlas('knight-7.webp') }])).toThrow('knight-7.webp');
  });

  it('works on the real ones: every name is new and different, and every atlas finds its pictures', () => {
    const all = stampAll(readAssets(new URL('../public/assets', import.meta.url).pathname));
    const to = new Set(all.map((f) => f.to));
    expect(to.size).toBe(all.length);
    for (const f of all) {
      expect(f.to).not.toBe(f.from);
      if (!f.from.endsWith('.json')) continue;
      for (const t of (JSON.parse(f.data as string) as { textures: { image: string }[] }).textures) expect(to.has(t.image), t.image).toBe(true);
    }
  });
});
