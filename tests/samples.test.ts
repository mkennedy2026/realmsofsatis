/** The recorded sounds: that their files are there, which cues they answer, and what is heard when they cannot be had. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BANK, SETS, type SetName } from '../src/client/audio/bank';
import { Samples, type Fetch } from '../src/client/audio/samples';
import { Sound } from '../src/client/audio/sound';
import { SOUNDS, type SoundName } from '../src/client/audio/synth';
import { ENEMIES } from '../src/sim/data/enemies';
import type { EnemyState, EnemyTypeId, SimEvent } from '../src/sim/types';
import { NO_INPUT } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { buildKeep } from './keep';

// Reads the whole of the art from disk, which takes a busy machine a while.
vi.setConfig({ testTimeout: 60_000 });

/** The score takes seconds to work out, and has nothing to do with this. */
vi.mock('../src/client/audio/music', () => ({ MUSIC_RATE: 16000, TRACKS: {} }));

const folder = fileURLToPath(new URL('../public/assets/audio/', import.meta.url));
const files = (set: SetName) => Array.from({ length: SETS[set].takes }, (_, i) => `${set}-${i + 1}.mp3`);
const sets = Object.keys(SETS) as SetName[];
const FOES = Object.keys(ENEMIES) as EnemyTypeId[];

/** Swings, steps and what is worn: these are as they were, by request. */
const KEPT = ['swing', 'swingBack', 'swingAxe', 'swingHeavy', 'swingBig', 'mace', 'kick', 'roll', 'step', 'rush', 'stepStone', 'stepWood', 'stepEarth', 'stepWater', 'stepBone', 'stepHeavy', 'gearKnight', 'gearPaladin', 'gearMage', 'gearArcher'];

describe('the bank of recordings', () => {
  it('has a real sound file for every take, and none that nothing plays', () => {
    const there = readdirSync(folder).filter((f) => f.endsWith('.mp3'));
    expect(there.sort()).toEqual([...sets.flatMap(files), 'room-hall.mp3', 'room-vault.mp3'].sort());
    let size = 0;
    for (const f of there) {
      const data = readFileSync(folder + f);
      size += data.length;
      expect(data.length, f).toBeGreaterThan(800);
      expect(data.subarray(0, 3).toString() === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0), f).toBe(true);
    }
    expect(size).toBeLessThan(7_000_000);
  });

  it('answers every cue but the swings, the steps and the gear', () => {
    expect((Object.keys(SOUNDS) as SoundName[]).filter((n) => !BANK[n]).sort()).toEqual([...KEPT].sort());
    for (const [name, cue] of Object.entries(BANK)) {
      expect(sets, name).toContain(cue.set);
      expect(cue.gain, name).toBeGreaterThan(0.05);
      expect(cue.gain, name).toBeLessThan(3);
      expect(cue.rate, name).toBeGreaterThan(0.7);
      expect(cue.rate, name).toBeLessThan(1.3);
    }
    expect(new Set(Object.values(BANK).map((c) => c.set)).size).toBe(sets.length);
  });

  it('uses the options that were picked, with all of their takes', () => {
    const picked: [SoundName, SetName, number][] = [
      ['hurt_skeleton', 'bone-fracture', 4], ['die_skeleton', 'bone-rubble', 3], ['hitBoneEdge', 'bone-edge', 3], ['hitFleshEdge', 'flesh-edge', 4], ['hitIronEdge', 'iron-edge', 4],
      ['block', 'block', 4], ['guardBreak', 'guard-break', 2], ['parry', 'parry', 3], ['hurt', 'hurt', 4], ['die_bandit', 'man-death', 3], ['hurt_magmahound', 'brute-hurt', 4],
      ['die_magmahound', 'beast-death', 3], ['ember', 'fire-cast', 3], ['blast', 'fire-blast', 2], ['freeze', 'ice', 3], ['bowShot', 'bow', 4], ['hitFleshPoint', 'flesh-point', 4],
      ['chestOpen', 'chest-open', 2], ['coins', 'coins', 4], ['spoils', 'loot-drop', 3], ['gateOpen', 'gate', 1], ['barsFall', 'bars-fall', 1], ['entrance', 'boss-wakes', 1],
      ['roar', 'boss-roar', 2], ['click', 'click', 3], ['levelUp', 'level-up', 1],
    ];
    expect(picked).toHaveLength(26);
    for (const [cue, set, takes] of picked) {
      expect(BANK[cue], cue).toMatchObject({ set, rate: 1 });
      expect(SETS[set].takes, set).toBe(takes);
    }
  });

  it('says where every set comes from, and under what licence', () => {
    const credits = readFileSync(folder + 'CREDITS.md', 'utf8');
    expect(credits).toContain('https://creativecommons.org/publicdomain/zero/1.0/');
    for (const set of sets) expect(credits, set).toMatch(new RegExp(`^\\| ${set}[ (]`, 'm'));
  });
});

// ------------------------------------------------------------------ fetching

/** A decoder that knows a sound file from a page of HTML, as a browser's does. */
const opener = () => vi.fn(async (data: ArrayBuffer) => {
  if (new Uint8Array(data)[0] !== 1) throw new Error('not a sound');
  return { duration: 1 } as AudioBuffer;
});
const good = () => new Uint8Array([1]).buffer;
const settle = async () => {
  for (let i = 0; i < 30; i++) await vi.advanceTimersByTimeAsync(400);
};

describe('fetching them', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('takes a few at a time, a first take of each before any second', async () => {
    const asked: string[] = [];
    let now = 0;
    let most = 0;
    const s = new Samples(opener(), async (file) => {
      asked.push(file);
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 20));
      now--;
      return good();
    });
    s.fetch(['parry', 'block']);
    s.fetch(['parry']);
    await settle();
    expect(asked).toEqual(['parry-1', 'block-1', 'parry-2', 'block-2', 'parry-3', 'block-3', 'block-4'].map((f) => `audio/${f}.mp3`));
    expect(most).toBeLessThanOrEqual(6);
    expect(s.takes('parry')).toEqual([0, 1, 2]);
  });

  it('opens a sound when it is wanted, and only once', async () => {
    const open = opener();
    const s = new Samples(open, async () => good());
    s.fetch(['parry', 'block']);
    s.open(['block']);
    await settle();
    expect(open).toHaveBeenCalledTimes(4);
    expect(s.take('block', 0)).not.toBeInstanceOf(Promise);
    const first = s.take('parry', 0);
    expect(first).toBeInstanceOf(Promise);
    expect(s.take('parry', 0)).toBe(first);
    expect(await first).toBeTruthy();
    expect(s.take('parry', 0)).not.toBeInstanceOf(Promise);
    expect(open).toHaveBeenCalledTimes(5);
  });

  it('tries again when the line drops, and gives up in the end', async () => {
    let calls = 0;
    const s = new Samples(opener(), async () => {
      if (++calls < 3) throw new Error('offline');
      return good();
    });
    s.fetch(['gate']);
    await settle();
    expect(calls).toBe(3);
    expect(s.takes('gate')).toEqual([0]);

    const never = vi.fn<Fetch>(async () => Promise.reject(new Error('offline')));
    const t = new Samples(opener(), never);
    t.fetch(['gate']);
    await settle();
    expect(never).toHaveBeenCalledTimes(3);
    expect(t.takes('gate')).toEqual([]);
  });

  it('will not have a page of HTML for a sound', async () => {
    const s = new Samples(opener(), async () => new Uint8Array([60]).buffer);
    s.fetch(['gate']);
    await settle();
    expect(await s.take('gate', 0)).toBeUndefined();
    expect(s.takes('gate')).toEqual([]);
  });
});

// ------------------------------------------------------------------- playing

class Param {
  value = 0;
  setTargetAtTime(v: number): void {
    this.value = v;
  }
}
interface Heard {
  buffer: AudioBuffer & { file?: string };
  rate: number;
  gain: number;
}
/** As much of Web Audio as the game leans on. A sound is heard when its source is started. */
class FakeContext {
  static heard: Heard[] = [];
  state = 'running';
  currentTime = 1;
  sampleRate = 48000;
  destination = {};
  private node() {
    const n = { gain: new Param(), pan: new Param(), frequency: new Param(), threshold: new Param(), ratio: new Param(), to: [] as unknown[], connect: (o: unknown) => (n.to.push(o), o), disconnect: () => undefined };
    return n;
  }
  createGain = () => this.node();
  createConvolver = () => ({ ...this.node(), buffer: null, normalize: true });
  createDynamicsCompressor = () => this.node();
  createBiquadFilter = () => ({ ...this.node(), type: '' });
  createStereoPanner = () => this.node();
  createBuffer = (_: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) });
  createBufferSource = () => {
    const n = this.node();
    return Object.assign(n, {
      buffer: null as unknown as Heard['buffer'], loop: false, playbackRate: new Param(), onended: null,
      start(this: { buffer: Heard['buffer']; loop: boolean; playbackRate: Param; to: { gain: Param }[] }) {
        if (!this.loop) FakeContext.heard.push({ buffer: this.buffer, rate: this.playbackRate.value, gain: this.to[0].gain.value });
      },
    });
  };
  decodeAudioData = async (data: ArrayBuffer) => ({ file: new TextDecoder().decode(data), duration: 1 }) as unknown as AudioBuffer;
  resume = async () => undefined;
  suspend = async () => undefined;
}

describe('hearing them', () => {
  const heard = FakeContext.heard;
  let online = true;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('document', { baseURI: 'http://game/' });
    vi.stubGlobal('fetch', async (url: URL) => (online ? { ok: true, arrayBuffer: async () => new TextEncoder().encode(String(url)).buffer } : { ok: false, status: 404 }));
    heard.length = 0;
    online = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const started = async (wait = true) => {
    const s = new Sound(buildKeep());
    s.unlock();
    if (wait) for (let i = 0; i < 200; i++) await vi.advanceTimersByTimeAsync(20);
    return s;
  };

  it('plays the recording once it has come, never the same take twice running, at its own level', async () => {
    const s = await started();
    for (let i = 0; i < 12; i++) {
      s.play('parry');
      (s as unknown as { ctx: FakeContext }).ctx.currentTime += 1;
      await vi.advanceTimersByTimeAsync(1);
    }
    const names = heard.map((h) => h.buffer.file);
    expect(names).toHaveLength(12);
    for (const [i, n] of names.entries()) {
      expect(n).toMatch(/^http:\/\/game\/assets\/audio\/parry-[123]\.mp3$/);
      if (i) expect(n).not.toBe(names[i - 1]);
    }
    expect(heard[0].gain).toBeCloseTo(BANK.parry!.gain);
    expect(heard[0].rate).toBe(1);
  });

  it('opens one that is seldom heard as it is asked for', async () => {
    const s = await started();
    s.play('victory');
    expect(heard).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(heard.map((h) => h.buffer.file)).toEqual(['http://game/assets/audio/victory-1.mp3']);
  });

  it('is synthesised while they are on their way, and for good if they never come', async () => {
    const early = await started(false);
    early.play('parry');
    expect(heard).toHaveLength(1);
    expect(heard[0].buffer.file).toBeUndefined();
    online = false;
    heard.length = 0;
    const never = await started();
    never.play('parry');
    never.play('die_skeleton');
    expect(heard).toHaveLength(2);
    expect(heard.every((h) => h.buffer.file === undefined)).toBe(true);
  }, 30_000);

  it('leaves swings and steps as they were', async () => {
    const s = await started();
    for (const name of KEPT) s.play(name as SoundName);
    expect(heard).toHaveLength(KEPT.length);
    expect(heard.every((h) => h.buffer.file === undefined)).toBe(true);
  });

  it('rings the four bells of a puzzle at pitches that can be told apart', async () => {
    const s = await started();
    const sim = new Simulation(buildKeep());
    for (let mark = 0; mark < 4; mark++) {
      s.handle({ type: 'rung', thing: 0, mark, x: 0, y: 0 }, sim.state);
      await vi.advanceTimersByTimeAsync(1); // it is opened first, and would be dropped if that took long
      (s as unknown as { ctx: FakeContext }).ctx.currentTime += 1;
    }
    const rates = heard.map((h) => h.rate);
    expect(rates).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(rates[i] / rates[i - 1]).toBeGreaterThan(1.1);
  });
});

// ------------------------------------------------------- what the game asks for

describe('foes', () => {
  /** What is asked for as something happens to, or is done by, a foe of a kind. */
  const cues = (type: EnemyTypeId, make: (e: EnemyState, me: number) => SimEvent) => {
    const sim = new Simulation(buildKeep());
    const me = sim.addPlayer('local', 'knight');
    sim.step({ local: NO_INPUT });
    const e = sim.state.enemies[0];
    Object.assign(e, { type, hp: 10 });
    const s = new Sound(sim.dungeon);
    s.handle(make(e, me.id), sim.state, me.id);
    return Object.keys(s.played) as SoundName[];
  };
  const hit = (e: EnemyState, me: number, armored = false): SimEvent => ({ type: 'hit', targetId: e.id, sourceId: me, damage: 1, x: e.x, y: e.y, dir: 0, armored, how: 'strike' });

  it('are never heard as synthesised, whether struck, killed, woken or rising', () => {
    for (const type of FOES) {
      const all = [
        ...cues(type, (e, me) => hit(e, me)),
        ...cues(type, (e, me) => ({ type: 'death', actorId: e.id, by: me, x: e.x, y: e.y, dir: 0 })),
        ...cues(type, (e) => ({ type: 'alert', actorId: e.id })),
        ...cues(type, (e) => ({ type: 'rise', actorId: e.id, x: e.x, y: e.y })),
      ];
      expect(all).toContain(`hurt_${type}`);
      expect(all).toContain(`die_${type}`);
      for (const name of all) expect(BANK[name], `${type}: ${name}`).toBeDefined();
    }
  });

  it('sound of what they are made of', () => {
    const struck = (type: EnemyTypeId) => cues(type, (e, me) => hit(e, me)).find((n) => n.startsWith('hit'));
    expect(struck('skeleton')).toBe('hitBoneEdge');
    expect(struck('bonecaller')).toBe('hitBoneEdge');
    expect(struck('bandit')).toBe('hitFleshEdge');
    expect(struck('magmahound')).toBe('hitFleshEdge');
    expect(struck('deepminer')).toBe('hitFleshEdge');
    expect(struck('furnaceguard')).toBe('hitIronEdge');
    expect(struck('crystalcrawler')).toBe('hitStone');
    expect(struck('sentinelstone')).toBe('hitStone');
    expect(struck('mimic')).toBe('hitWood');
  });

  it('throw and burst into recorded bone', () => {
    expect(cues('bonecaller', (e) => ({ type: 'boltStopped', kind: 'bone', x: e.x, y: e.y, dir: 0 }))).toEqual(['boneStopped']);
    expect(cues('skeleton', (e) => ({ type: 'burst', kind: 'bone', x: e.x, y: e.y, r: 1 }))).toEqual(['dieBones']);
    expect(cues('skeleton', (e) => ({ type: 'rise', actorId: e.id, x: e.x, y: e.y }))).toEqual(['boneRise']);
  });
});
