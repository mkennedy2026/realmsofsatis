import { describe, expect, it } from 'vitest';
import { LOOPS, RATE, SOUNDS, echo } from '../src/client/audio/synth';

const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('sounds', () => {
  it('are audible, never clip, start and end in silence', () => {
    for (const [name, variants] of Object.entries(SOUNDS)) {
      variants.forEach((make, i) => {
        const a = make();
        const id = `${name} ${i}`;
        expect(a.every(Number.isFinite), id).toBe(true);
        expect(peak(a), id).toBeGreaterThan(0.1);
        expect(peak(a), id).toBeLessThanOrEqual(0.9);
        expect(rms(a), id).toBeGreaterThan(0.004);
        expect(Math.abs(a[0]), id).toBeLessThan(0.05);
        expect(Math.abs(a[a.length - 1]), id).toBeLessThan(0.001);
        expect(Math.abs(a.reduce((s, v) => s + v, 0) / a.length), `${id} is off centre`).toBeLessThan(0.05);
      });
    }
  });

  it('that repeat have no two variants alike', () => {
    for (const [name, variants] of Object.entries(SOUNDS)) {
      const seen = new Set(variants.map((make) => make().slice(200, 260).join()));
      expect(seen.size, name).toBe(variants.length);
    }
  });

  it('that loop join up without a jump', () => {
    for (const [name, make] of Object.entries(LOOPS)) {
      const a = make();
      expect(a.every(Number.isFinite), name).toBe(true);
      expect(a.length / RATE, name).toBeGreaterThan(4);
      let step = 0;
      for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]));
      expect(Math.abs(a[0] - a[a.length - 1]), `${name} seam`).toBeLessThanOrEqual(step);
      expect(rms(a), name).toBeGreaterThan(0.02);
    }
  });

  it('echo dies away', () => {
    const a = echo();
    expect(rms(a.slice(0, 6400))).toBeGreaterThan(rms(a.slice(-6400)) * 20);
  });
});
