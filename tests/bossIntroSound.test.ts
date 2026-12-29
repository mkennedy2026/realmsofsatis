/** The cue for a boss entrance: heard once, however often it is asked for. */
import { describe, expect, it } from 'vitest';
import { Sound } from '../src/client/audio/sound';
import { buildKeep } from './keep';

describe('the cue for a boss entrance', () => {
  const sound = () => new Sound(buildKeep());

  it('is something waking below, once for each entrance', () => {
    const s = sound();
    for (let frame = 0; frame < 60; frame++) s.entrance('1:2');
    expect(s.played).toEqual({ entrance: 1 });
    s.entrance('3:9');
    expect(s.played).toEqual({ entrance: 2 });
    s.entrance('1:2');
    expect(s.played.entrance).toBe(2);
  });

  it('is heard again in a new run', () => {
    const s = sound();
    s.entrance('1:2');
    s.forgetEntrances();
    s.entrance('1:2');
    expect(s.played.entrance).toBe(2);
  });
});
