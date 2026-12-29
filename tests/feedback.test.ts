import { expect, it, vi } from 'vitest';
import { WorldView } from '../src/client/world/view';
import { SOUNDS } from '../src/client/audio/synth';

it('uses the friendly green health fill for any bound servant, never hostile ones', () => {
  const health = vi.fn();
  const draw = Reflect.get(WorldView.prototype, 'health');
  for (const owner of [0, 8, undefined]) {
    draw.call({over:{shining:()=>({health})}}, {owner, hp:3, maxHp:6, radius:0.3, bleed:0}, 2, 3, null);
    expect(health.mock.lastCall?.[4]).toBe(0.5);
    expect(Boolean(health.mock.lastCall?.[7])).toBe(owner !== undefined);
  }
});
it('varies each walking surface over at least eight distinct takes', () => {
  for (const set of [SOUNDS.stepStone,SOUNDS.stepWood,SOUNDS.stepEarth,SOUNDS.stepWater]) {
    expect(new Set(set.map(make=>make().join())).size).toBeGreaterThanOrEqual(8);
  }
});
