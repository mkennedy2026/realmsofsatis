import { describe, expect, it } from 'vitest';
import { cleanProfile, fromCode, toCode } from '../src/meta/profile';
import { pointsAt } from '../src/sim/build';
import { standing } from '../src/sim/data/xp';

// Exported by the original positional skill encoder, before the tree changed.
const OLD_HERO = 'SATIS1-WzI4MywzNzUsMiwxLCIiLDAsW1sia25pZ2h0IiwxMDQ2NywiQUFCQ0RFRiIsIkUiLCJodHJlZW9sZCIsIk9sZCBIZXJvIixbMCwwLDAsMCwwLDBdLDBdXV0.0rghw7v';
const xp = 10467;
const hero = { id: 'htreeold', classId: 'knight', name: 'Old Hero', xp } as const;
const learned = ['k_health', 'k_jar', 'k_rush', 'k_rise'];
const oldBuild = { ...hero, learned: ['k_health', 'k_health', 'k_brace', 'k_tough', 'k_jar', 'k_rush', 'k_rise'], ability: 'k_rush' };

describe('skill tree save compatibility', () => {
  it('preserves legacy hero and account data, discarding only obsolete allocations', () => {
    const p = cleanProfile({ coins: 283, earned: 375, runs: 2, wins: 1, characters: [oldBuild] });
    expect(p).toMatchObject({ coins: 283, earned: 375, runs: 2, wins: 1, characters: [{ ...hero, learned, ability: 'k_rush' }] });
    expect(pointsAt(standing(p.characters[0].xp).level) - p.characters[0].learned.length).toBe(6);
    expect(cleanProfile(p)).toEqual(p);
  });

  it('imports a pre-tree code and writes retained skills back in original letter positions', () => {
    const imported = fromCode(OLD_HERO);
    expect(imported).toMatchObject({ coins: 283, earned: 375, runs: 2, wins: 1, characters: [{ ...hero, learned, ability: 'k_rush' }] });
    const exported = toCode(imported!);
    const body = Buffer.from(exported.slice('SATIS1-'.length).split('.')[0], 'base64url').toString('utf8');
    expect(JSON.parse(body)[6][0].slice(0, 4)).toEqual(['knight', xp, 'ADEF', 'E']);
    expect(fromCode(exported)).toEqual(imported);
  });
});
