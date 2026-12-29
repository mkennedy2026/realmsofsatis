import { expect, it } from 'vitest';
import { modelFrom } from './casts';

it('ships the sculpted crusher on a shared atlas with independent moving parts', () => {
  const claw = modelFrom('claw');
  let faces = 0;
  for (const name of ['jaw', 'ram', 'chain', 'frame', 'slide']) {
    const g = claw.geometry(name);
    expect(g.attributes.uv.count).toBe(g.attributes.position.count);
    expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
    faces += g.index!.count / 3;
  }
  expect(faces).toBeLessThan(24000);
});
