/** Player shots hit the visible body, not its movement circle or an overhead projection. */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/data/enemies';
import { SHOWN } from '../src/sim/data/silhouettes';
import type { EnemyTypeId } from '../src/sim/types';
import { arena } from './arena';

const types = Object.keys(ENEMIES) as EnemyTypeId[];
const classes = ['mage', 'warlock', 'archer'] as const;
const shot = (classId: typeof classes[number], type: EnemyTypeId, off: number, angle = 0): boolean => {
  const { foes: [e], press } = arena({ classId, foes: [[type, 18, 12]], at: {
    x: 18 - 5 * Math.cos(angle) - off * Math.sin(angle),
    y: 12 - 5 * Math.sin(angle) + off * Math.cos(angle),
  }, still: true });
  return press({ attack: true, aim: angle }, 1).some((ev) => (ev.type === 'hit' || ev.type === 'block') && ev.targetId === e.id);
};

describe.each(classes)('a %s’s projectile', (classId) => {
  it.each(types)('hits the visible width of a %s on either side', (type) => {
    const [half] = SHOWN[type];
    for (const off of [0, -half, half]) expect(shot(classId, type, off), `off ${off}`).toBe(true);
    for (const off of [-(half + 0.3), half + 0.3]) expect(shot(classId, type, off), `off ${off}`).toBe(false);
  });

  it('catches a wide foe off centre from a different heading', () => {
    expect(shot(classId, 'kingdong', 0.7, Math.PI / 2)).toBe(true);
  });

  it('cannot reach a wide foe around the edge of a wall', () => {
    const { foes: [e], press } = arena({ classId, foes: [['kingdong', 18, 12.25]], at: { x: 13, y: 11.65 }, still: true,
      build: (b, room) => { b.barrier('gate', 17, 12, 17, 12, room); b.barrier('gate', 18, 12, 18, 12, room); } });
    // Put the centre just behind the wall edge while the flight itself stays in open space.
    e.x = 18.5;
    e.y = 12.25;
    expect(press({ attack: true, aim: 0 }, 1).some((ev) => (ev.type === 'hit' || ev.type === 'block') && ev.targetId === e.id)).toBe(false);
  });
});

it('catches the struck foe in a heavy ball of fire wherever on its body it was struck', () => {
  for (const off of [-0.9, 0.9]) {
    const { foes: [e], step } = arena({ classId: 'mage', foes: [['kingdong', 18, 12]], at: { x: 13, y: 12 + off }, still: true });
    step(2, (t) => ({ attack: t < 1, aim: 0 }));
    expect(e.hp, `off ${off}`).toBeLessThan(e.maxHp);
  }
});