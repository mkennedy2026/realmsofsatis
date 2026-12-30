import { describe, expect, it } from 'vitest';
import { cleanCharacters } from '../src/meta/characters';
import { count } from '../src/meta/profile';
import { Room, type Book, type Send } from '../src/net/room';
import { CAPSTONE_IDS, SKILLS, skillNote, type SkillId } from '../src/sim/data/skills';
import { levelCost } from '../src/sim/data/xp';

const xpFor = (level: number) => Array.from({ length: level - 1 }, (_, i) => levelCost(i + 1)).reduce((a, b) => a + b, 0);

function camp(level: number) {
  const hero = { id: 'htree', name: 'Old Hero', classId: 'knight', xp: xpFor(level), learned: [], ability: null } as const;
  let characters = cleanCharacters([hero, { ...hero, id: 'hother' }], count);
  const book: Book = { of: () => characters, teach: () => {}, set: (_, v) => { characters = cleanCharacters(v, count); } };
  const room = new Room('v', 'key', () => 12345, 1, book);
  const client: Send = () => {};
  room.receive(client, { t: 'hello', version: 'v', token: 'Ann', hostKey: 'key', classId: 'knight', hero: hero.id });
  const learn = (id: SkillId) => room.receive(client, { t: 'train', classId: 'knight', hero: hero.id, order: { act: 'learn', id } });
  const reset = () => room.receive(client, { t: 'train', classId: 'knight', hero: hero.id, order: { act: 'reset' } });
  return { hero, learn, reset, record: () => book.of('Ann') };
}

describe('authoritative camp training', () => {
  it('rejects malformed wire skill IDs without throwing', () => {
    const { hero, learn, record } = camp(10);
    expect(() => learn({ toString: null } as unknown as SkillId)).not.toThrow();
    expect(record()[0]).toMatchObject(hero);
  });

  it('rejects client requests for skipped tiers, foreign IDs, duplicate ranks and conflicts', () => {
    const { hero, learn, record } = camp(10);
    for (const id of ['k_unbroken', 'k_rush', 'm_quick', 'constructor', 'k_health', 'k_brace', 'k_health', 'k_tough', 'k_jar', 'k_rush', 'k_rise', 'k_unbroken', 'k_iron_wall'] as SkillId[]) learn(id);
    expect(record()).toMatchObject([{ ...hero, learned: ['k_health', 'k_tough', 'k_rush', 'k_rise', 'k_unbroken'], ability: 'k_rush' }, { id: 'hother', xp: hero.xp, learned: [] }]);
  });

  it('uses the stored XP budget and resets without charging or changing another hero', () => {
    const { hero, learn, reset, record } = camp(9);
    for (const id of ['k_health', 'k_jar', 'k_rush', 'k_rise', 'k_unbroken'] as const) learn(id);
    expect(record()[0]).toMatchObject({ learned: ['k_health', 'k_jar', 'k_rush', 'k_rise'], ability: 'k_rush' });
    reset();
    expect(record()).toMatchObject([hero, { ...hero, id: 'hother' }]);
    learn('k_brace');
    expect(record()[0]).toMatchObject({ ...hero, learned: ['k_brace'] });
  });
});

it('exposes thirty capstones with stable pitch-derived IDs and passive notes', () => {
  const capstones = CAPSTONE_IDS.map((id) => SKILLS[id]);
  expect(new Set(CAPSTONE_IDS).size).toBe(30);
  for (const { id, classId, name, needs, ranks, small, ability } of capstones) {
    expect(id).toBe(`${classId[0]}_${name.toLowerCase().replaceAll(' ', '_')}`);
    expect([needs, ranks, small, ability]).toEqual([4, 1, undefined, undefined]);
    expect(skillNote(id)).toMatch(/^.+\.$/);
  }
});
