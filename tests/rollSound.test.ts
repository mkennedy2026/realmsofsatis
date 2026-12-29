import { describe, expect, it } from 'vitest';
import { RATE, SOUNDS } from '../src/client/audio/synth';

/** How much of the sound lies up where a bone ticks: share of energy left after a 1.6 kHz high pass. */
function bright(s: Float32Array): number {
  const a = 1 / (1 + (2 * Math.PI * 1600) / RATE);
  let x1 = 0, y1 = 0, x2 = 0, y2 = 0, high = 0, all = 0;
  for (const v of s) {
    y1 = a * (y1 + v - x1); x1 = v;
    y2 = a * (y2 + y1 - x2); x2 = y1;
    high += y2 * y2; all += v * v;
  }
  return high / all;
}

describe('the roll', () => {
  it('rolls without the old bone knocks', () => {
    for (const take of SOUNDS.roll) expect(bright(take())).toBeLessThan(0.025);
  });
});
