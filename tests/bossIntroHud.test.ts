/** The name and epithet put up while a boss makes his entrance, read from the state alone. */
import { describe, expect, it } from 'vitest';
import { BossCard, bossIntroOf } from '../src/client/hud/bossIntro';
import { ENEMIES } from '../src/sim/data/enemies';
import type { EnemyTypeId } from '../src/sim/types';
import { arena } from './arena';

const met = (type: EnemyTypeId) => {
  const s = arena({ role: 'lair', at: { x: 18, y: 15 }, foes: [[type, 18, 8]] });
  s.step(0.1);
  return s;
};

describe('the card for a boss entrance', () => {
  it.each(['dutchman', 'warlord', 'bonecaller', 'twin', 'minerboss', 'kingdong'] as const)('names %s with his epithet', (type) => {
    const card = bossIntroOf(met(type).sim.state);
    expect(card).toMatchObject({ name: ENEMIES[type].name, epithet: ENEMIES[type].epithet, seconds: ENEMIES[type].intro });
  });

  it('is there for someone who has only been sent the state, part of the way through', () => {
    const s = met('kingdong');
    s.step(1);
    const card = bossIntroOf(JSON.parse(JSON.stringify(s.sim.state)))!;
    expect(card.elapsed).toBeCloseTo(1.1, 1);
    expect(card.elapsed + card.left).toBeCloseTo(card.seconds);
    expect(card.key).toBe(bossIntroOf(s.sim.state)!.key);
  });

  it('names the boss currently framed when different rooms introduce bosses at the same time', () => {
    const dutch = met('dutchman');
    const foreman = { ...met('minerboss').foes[0], roomId: dutch.room + 1, id: 999 };
    dutch.sim.state.enemies.push(foreman);
    expect(bossIntroOf(dutch.sim.state)?.name).toBe(ENEMIES.dutchman.name);
    expect(bossIntroOf(dutch.sim.state, foreman.roomId)?.name).toBe(ENEMIES.minerboss.name);
  });

  it('is gone when the entrance is over', () => {
    const s = met('minerboss');
    s.step(5);
    expect(bossIntroOf(s.sim.state)).toBeNull();
  });
});

/** A canvas that only remembers what was asked of it. */
function canvas() {
  const written: { text: string; y: number; alpha: number; size: number }[] = [];
  const bars: number[] = [];
  const g = {
    font: '', globalAlpha: 1,
    save() {}, restore() {},
    fillRect(_x: number, _y: number, w: number) { bars.push(w); },
    measureText(t: string) { return { width: t.length * parseFloat(/([\d.]+)px/.exec(g.font)![1]) * 0.6 }; },
    fillText(text: string, _x: number, y: number) { written.push({ text, y, alpha: g.globalAlpha, size: parseFloat(/([\d.]+)px/.exec(g.font)![1]) }); },
  };
  return { g: g as unknown as CanvasRenderingContext2D, written, bars };
}

describe('how the card is drawn', () => {
  const card = { key: '1:2', name: 'King Dong', epithet: 'Lord Under the Mountain', seconds: 4, elapsed: 0, left: 4 };
  const at = (elapsed: number, reduced = false, width = 1200) => {
    const c = canvas();
    new BossCard(c.g).draw({ ...card, elapsed, left: card.seconds - elapsed }, width, 800, 1, reduced);
    const find = (part: string) => c.written.find((w) => w.text.includes(part));
    return { ...c, name: find('King') ?? find('KING'), epithet: find('Lord') };
  };

  it('brings the name up into place, with the epithet after it, and takes both away', () => {
    const [early, held, last] = [at(0.2), at(2), at(3.9)];
    expect(early.name!.y).toBeGreaterThan(held.name!.y);
    expect(early.epithet).toBeUndefined();
    expect(held.epithet!.alpha).toBe(1);
    expect(held.epithet!.y).toBeGreaterThan(held.name!.y);
    expect(last.name!.alpha).toBeLessThan(0.5);
    expect(Math.max(...early.bars)).toBeLessThanOrEqual(1200);
    expect(early.bars.at(-1)!).toBeLessThan(held.bars.at(-1)!);
  });

  it('moves nothing for someone who asks for less motion, and says it all at once', () => {
    const [early, held] = [at(0.4, true), at(2, true)];
    expect(early.name!.y).toBe(held.name!.y);
    expect(early.epithet!.y).toBe(held.epithet!.y);
    expect(early.bars).toEqual(held.bars);
  });

  it('fits a narrow screen', () => {
    const narrow = at(2, false, 320);
    for (const w of narrow.written) expect(w.text.length * w.size * 0.6).toBeLessThanOrEqual(320);
  });
});
