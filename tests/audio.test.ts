import { describe, expect, it } from 'vitest';
import { MUSIC_RATE, TRACKS } from '../src/client/audio/music';
import { LOOPS, RATE, SOUNDS, echo } from '../src/client/audio/synth';

const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('sounds', () => {
  it('includes hit and defeat cues for all Depths enemies', () => {
    for (const id of ['deepminer','magmahound','crystalcrawler','furnaceguard','sentinelstone','minerboss','kingdong']) {
      for (const cue of ['hurt','die']) expect(SOUNDS).toHaveProperty(`${cue}_${id}`);
    }
  });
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
  }, 30_000);

  it('that repeat have no two variants alike', () => {
    for (const [name, variants] of Object.entries(SOUNDS)) {
      const seen = new Set(variants.map((make) => make().join()));
      expect(seen.size, name).toBe(variants.length);
      expect(variants.length, name).toBeGreaterThanOrEqual(3);
    }
  }, 30_000);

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

describe('music', () => {
  const written = Object.entries(TRACKS).map(([name, write]) => {
    const work = write();
    let pauses = 0;
    let step = work.next();
    while (!step.done) {
      pauses++;
      step = work.next();
    }
    return { name, samples: step.value, pauses };
  });

  it('is audible, does not clip, and stops for breath while it is being written', () => {
    for (const { name, samples, pauses } of written) {
      expect(samples.every(Number.isFinite), name).toBe(true);
      expect(peak(samples), name).toBeGreaterThan(0.3);
      expect(peak(samples), name).toBeLessThanOrEqual(0.81);
      expect(rms(samples), name).toBeGreaterThan(0.03);
      expect(pauses, name).toBeGreaterThanOrEqual(16);
    }
  });

  it('keeps every track the same length, and runs round without a click', () => {
    expect(new Set(written.map((t) => t.samples.length)).size).toBe(1);
    expect(written[0].samples.length / MUSIC_RATE).toBeGreaterThan(20);
    for (const { name, samples: a } of written) {
      let step = 0;
      for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]));
      expect(Math.abs(a[0] - a[a.length - 1]), name).toBeLessThanOrEqual(step);
    }
  });
});

describe('the pieces of a score', () => {
  it('grow from walking about, to a fight, to the boss', () => {
    const loud = (name: 'explore' | 'fight' | 'captain') => {
      const work = TRACKS[name]();
      let step = work.next();
      while (!step.done) step = work.next();
      return rms(step.value);
    };
    expect(loud('fight')).toBeGreaterThan(loud('explore'));
    expect(loud('captain')).toBeGreaterThan(loud('fight'));
  });
});
