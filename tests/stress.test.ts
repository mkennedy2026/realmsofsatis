/**
 * Rough handling. A short run is part of `npm test`; `npm run stress` plays
 * hundreds of games. Set STRESS_GAMES to choose how many.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLASS_IDS } from '../src/sim/data/classes';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { buildKeep } from './keep';
import { NO_INPUT, type PlayerInput } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { makeBot } from './bot';
import { broken } from './invariants';

const GAMES = Number(process.env.STRESS_GAMES ?? 12);
const level = buildKeep();
/** A fresh dungeon for most games, and the one that never changes for the rest. */
const levelFor = (seed: number) => (seed % 4 === 0 ? level : buildDutchesDungeon(seed));

describe('stress', () => {
  it(`breaks no rule in ${GAMES} erratic games, with players joining, leaving and reloading`, { timeout: 3_600_000 }, () => {
    let ticks = 0;
    for (let seed = 1; seed <= GAMES; seed++) {
      let s = seed * 7919;
      const random = () => (s = (s * 48271) % 2147483647) / 2147483647;
      const map = levelFor(seed);
      let sim = new Simulation(map, seed, (['squire', 'knight', 'lord'] as const)[seed % 3]);
      let joined = 0;
      const inputs: Record<string, PlayerInput> = {};
      const bots: Record<string, () => PlayerInput> = {};
      const join = () => {
        const id = `p${joined++}`;
        sim.addPlayer(id, CLASS_IDS[(seed + joined) % CLASS_IDS.length]);
        bots[id] = makeBot(sim, id);
      };
      for (let i = 0; i <= seed % 4; i++) join();

      for (let tick = 0; tick < 60 * 60 && sim.state.phase === 'playing'; tick++) {
        const { players } = sim.state;
        if (random() < 0.0006 && players.length < 4) join();
        if (random() < 0.0004 && players.length > 1) sim.removePlayer(players[Math.floor(random() * players.length)].playerId);
        if (random() < 0.0003) {
          const saved = JSON.parse(JSON.stringify(sim.state));
          sim = new Simulation(map, 0);
          sim.restore(saved);
          for (const p of sim.state.players) bots[p.playerId] = makeBot(sim, p.playerId);
        }
        for (const p of sim.state.players) {
          if (seed % 5 === 0 && p.action !== 'dead') p.hp = Math.max(p.hp, 60); // some games run long
          if (inputs[p.playerId] && random() > 0.05) continue; // stale input, as over a bad connection
          inputs[p.playerId] =
            random() < 0.6
              ? bots[p.playerId]()
              : { moveX: random() * 2 - 1, moveY: random() * 2 - 1, aim: (random() - 0.5) * 7, attack: random() < 0.5, block: random() < 0.4, dodge: random() < 0.15, ability: random() < 0.1, drink: random() < 0.1, use: random() < 0.3, choose: Math.floor(random() * 5) - 1, order: random() < 0.5 ? null : { act: random() < 0.8 ? 'equip' : 'drop', item: Math.floor(random() * 30) } };
        }
        const problem = broken(sim, sim.step(inputs));
        if (problem) throw new Error(`seed ${seed}: ${problem}`);
        ticks++;
      }
    }
    console.log(`${GAMES} games, ${(ticks / 3600).toFixed(0)} minutes of play`);
  });

  it('shrugs off input no honest client would send', () => {
    const ok = { ...NO_INPUT };
    const nasty: unknown[] = [
      null, undefined, 7, 'north', [], {},
      { ...ok, moveX: NaN }, { ...ok, moveX: Infinity, moveY: -Infinity }, { ...ok, aim: NaN, attack: true },
      { ...ok, aim: Infinity }, { ...ok, aim: 1e300, attack: true }, { moveX: '1', moveY: {}, aim: '2', attack: 'yes', block: 1 },
      { ...ok, choose: 1e9, use: 'yes' }, { ...ok, choose: -7 }, { ...ok, choose: NaN, use: true },
    ];
    for (const input of nasty) {
      const sim = new Simulation(level, 1);
      sim.addPlayer('p');
      for (let t = 0; t < 90; t++) expect(broken(sim, sim.step({ p: input as PlayerInput })), String(JSON.stringify(input))).toBeNull();
    }
  });

  it('gives a cheat who asks for enormous speed no more than anyone else', () => {
    const run = (moveX: number) => {
      const sim = new Simulation(level, 1);
      const p = sim.addPlayer('p');
      for (let t = 0; t < 60; t++) sim.step({ p: { ...NO_INPUT, moveX } });
      return p.x;
    };
    expect(run(1e9)).toBeCloseTo(run(1), 6);
  });

  it('is not confused by a player named after something built in', () => {
    for (const id of ['constructor', '__proto__', 'toString']) {
      const sim = new Simulation(level, 1);
      sim.addPlayer(id);
      for (let t = 0; t < 30; t++) expect(broken(sim, sim.step({}))).toBeNull();
    }
  });
});

describe('the game logic', () => {
  it('stays separate from drawing, the browser, real time and unseeded chance', () => {
    const root = join(import.meta.dirname, '../src/sim');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const code = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const [, from] of code.matchAll(/from\s+'([^']+)'/g)) {
        expect(from.startsWith('.') && !/client|net/.test(from), `${file} imports ${from}`).toBe(true);
      }
      expect(code, file).not.toMatch(/\b(Phaser|window|document|navigator|localStorage|requestAnimationFrame|setTimeout|setInterval|performance|Date)\b|Math\.random/);
    }
  });
});
