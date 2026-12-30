/**
 * How often the computer player gets through a whole realm. Not a check but a measure, so it runs only when asked:
 * BALANCE_GAMES=40 [BALANCE_CLASS=mage] [BALANCE_REALM=2] [BALANCE_DIFFICULTY=lord] [BALANCE_XP=4000] npx vitest run tests/balance.test.ts
 */
import { describe, expect, it } from 'vitest';
import { CLASS_IDS } from '../src/sim/data/classes';
import type { DifficultyId } from '../src/sim/data/difficulty';
import { SKILL_TIERS, type SkillId } from '../src/sim/data/skills';
import { LEVELS } from '../src/sim/dungeon/levels';
import type { ClassId } from '../src/sim/types';
import { Simulation, type Unlocked } from '../src/sim/world';
import { makeBot } from './bot';
import { makeDepthsBot } from './depthsBot';

const { BALANCE_GAMES, BALANCE_CLASS, BALANCE_REALM = '1', BALANCE_DIFFICULTY = 'knight', BALANCE_XP = '0', BALANCE_RAISE, BALANCE_FROM = '1', BALANCE_PARTY = '1' } = process.env;
const GAMES = Number(BALANCE_GAMES ?? 0);
const MINUTES = 25;

function play(classId: ClassId, seed: number) {
  const realm = Number(BALANCE_REALM);
  const sim = new Simulation(LEVELS[realm - 1].build!(seed), seed, BALANCE_DIFFICULTY as DifficultyId, realm);
  // The first choice of every tier, one path after another.
  const learned: SkillId[] = SKILL_TIERS[classId].flatMap((tiers) => tiers.map((t) => t[0] as SkillId));
  const worn = BALANCE_RAISE ? { worn: { suit: 'bonevestment', raise: BALANCE_RAISE, marks: {} } } : {};
  const party = Number(BALANCE_PARTY);
  const bots: [string, ReturnType<typeof makeBot>][] = [];
  for (let i = 0; i < party; i++) {
    sim.addPlayer(`p${i}`, i ? CLASS_IDS[(CLASS_IDS.indexOf(classId) + i) % CLASS_IDS.length] : classId, {}, { xp: Number(BALANCE_XP), skills: i ? {} : { learned }, ...worn } as Unlocked);
    bots.push([`p${i}`, realm === 2 ? makeDepthsBot(sim, `p${i}`) : makeBot(sim, `p${i}`, { explore: true })]);
  }
  if (party > 1) sim.setParty(party);
  const [me] = sim.state.players;
  let hall = false;
  while (sim.state.phase === 'playing' && sim.state.tick < MINUTES * 3600) {
    const events = sim.step(Object.fromEntries(bots.map(([id, bot]) => [id, bot()])));
    hall ||= events.some((e) => e.type === 'bossIntro' && ['dutchman', 'kingdong'].includes(sim.state.enemies.find((o) => o.id === e.actorId)?.type ?? ''));
  }
  const slain = sim.state.enemies.filter((e) => e.action === 'dead').length / sim.state.enemies.length;
  return { won: sim.state.phase === 'victory', hall, slain, boons: me.boons.length, coins: me.coins, minutes: sim.state.tick / 3600, stuck: sim.state.phase === 'playing' };
}

describe.skipIf(!GAMES)('balance', () => {
  for (const id of CLASS_IDS.filter((c) => !BALANCE_CLASS || c === BALANCE_CLASS)) {
    it(id, { timeout: 7_200_000 }, () => {
      const games = Array.from({ length: GAMES }, (_, i) => play(id, Number(BALANCE_FROM) + i));
      const mean = (of: (g: (typeof games)[number]) => number) => games.reduce((n, g) => n + of(g), 0) / GAMES;
      const percent = (of: (g: (typeof games)[number]) => boolean) => `${(100 * mean((g) => Number(of(g)))).toFixed(0)}%`;
      console.log(`BALANCE realm ${BALANCE_REALM} ${BALANCE_DIFFICULTY} xp ${BALANCE_XP} ${BALANCE_RAISE ?? ''} ${id}: won ${percent((g) => g.won)}, saw the last boss ${percent((g) => g.hall)}, slain ${(100 * mean((g) => g.slain)).toFixed(0)}%, boons ${mean((g) => g.boons).toFixed(1)}, coins ${mean((g) => g.coins).toFixed(0)}, ${mean((g) => g.minutes).toFixed(1)} min, out of time ${percent((g) => g.stuck)}`);
      expect(games).toHaveLength(GAMES);
    });
  }
});
