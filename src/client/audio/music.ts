/**
 * The score, written out note by note and played on instruments made of sums of
 * sines. Three pieces share one tempo and one line of chords, sixteen bars of
 * slow six-eight in D minor, so that they can be faded into one another at any
 * moment. Each is a generator that stops for breath, because working a whole
 * piece out at once would hold up the game.
 */
export const MUSIC_RATE = 22050;
type Samples = Float32Array;

/** Six steps to a bar, at 68 slow beats a minute. */
const STEP = 60 / 68 / 3;
const BAR = STEP * 6;
const LENGTH = Math.round(BAR * 16 * MUSIC_RATE);

const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** One turn of a waveform, from the loudness of each of its harmonics. */
function wave(harmonics: number[]): Samples {
  const out = new Float32Array(2049);
  for (let i = 0; i < out.length; i++) harmonics.forEach((g, k) => (out[i] += g * Math.sin((2 * Math.PI * (k + 1) * i) / 2048)));
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return out.map((v) => v / top);
}

const STRINGS = wave([1, 0.62, 0.42, 0.3, 0.17, 0.12, 0.07, 0.05]);

interface Instrument {
  wave: Samples;
  attack: number;
  release: number;
  /** Seconds for a plucked string to die away. Bowed and blown ones hold instead. */
  ring?: number;
  /** How far apart its two voices are tuned. */
  spread: number;
  vibrato: number;
}

const CHOIR: Instrument = { wave: wave([1, 0.35, 0.5, 0.16, 0.05]), attack: 0.9, release: 1.1, spread: 0.004, vibrato: 0.004 };
const BASS: Instrument = { wave: STRINGS, attack: 0.35, release: 0.5, spread: 0.003, vibrato: 0 };
const HARP: Instrument = { wave: wave([1, 0.55, 0.28, 0.2, 0.08]), attack: 0.004, ring: 1.5, release: 0.1, spread: 0.0015, vibrato: 0 };
const SPICCATO: Instrument = { wave: STRINGS, attack: 0.018, ring: 0.42, release: 0.05, spread: 0.004, vibrato: 0 };
const HORN: Instrument = { wave: wave([0.8, 1, 0.7, 0.45, 0.3, 0.16, 0.08]), attack: 0.06, release: 0.16, spread: 0.003, vibrato: 0.005 };

/** Adds a note. Whatever runs past the end of the piece wraps round to the start. */
function note(out: Samples, on: Instrument, midi: number, start: number, seconds: number, gain: number): void {
  const offset = Math.round(start * MUSIC_RATE);
  const held = on.ring ? Math.max(seconds, on.ring) : seconds;
  const n = Math.round((held + on.release) * MUSIC_RATE);
  const step = (pitch(midi) * 2048) / MUSIC_RATE;
  let [a, b] = [0, 700];
  let fade = 1;
  const fading = on.ring ? Math.exp(-4.6 / (on.ring * MUSIC_RATE)) : 1;
  for (let i = 0; i < n; i++) {
    const t = i / MUSIC_RATE;
    const bend = on.vibrato ? 1 + on.vibrato * Math.min(1, t * 2) * Math.sin(t * 31) : 1;
    a = (a + step * bend * (1 + on.spread)) % 2048;
    b = (b + step * bend * (1 - on.spread)) % 2048;
    fade *= fading;
    const env = Math.min(1, t / on.attack) * Math.min(1, (held + on.release - t) / on.release) * fade;
    out[(offset + i) % out.length] += (on.wave[a | 0] + on.wave[b | 0]) * 0.5 * env * gain;
  }
}

function drum(out: Samples, start: number, from: number, to: number, ring: number, gain: number, slap: number): void {
  const offset = Math.round(start * MUSIC_RATE);
  const n = Math.round(ring * 1.4 * MUSIC_RATE);
  let phase = 0;
  let seed = (offset * 7 + 13) | 0;
  let skin = 0;
  for (let i = 0; i < n; i++) {
    const t = i / MUSIC_RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t * 30))) / MUSIC_RATE;
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    skin += (seed / 2 ** 31 - skin) * 0.3;
    out[(offset + i) % out.length] += gain * (Math.sin(phase) * Math.exp((-5 * t) / ring) + skin * slap * Math.exp(-t * 60));
  }
}

/** Bass note and chord for each bar, as MIDI numbers. */
const CHORDS: [bass: number, chord: number[]][] = (() => {
  const dm: [number, number[]] = [38, [57, 62, 65]];
  const bb: [number, number[]] = [34, [58, 62, 65]];
  const c: [number, number[]] = [36, [55, 60, 64]];
  const a: [number, number[]] = [33, [57, 61, 64]];
  const gm: [number, number[]] = [31, [55, 58, 62]];
  const f: [number, number[]] = [41, [57, 60, 65]];
  return [dm, dm, bb, c, dm, dm, gm, a, f, c, gm, dm, bb, c, a, dm];
})();

/** [bar, step, note] */
const HARP_TUNE = [
  [0, 3, 74], [1, 0, 69], [2, 3, 77], [2, 5, 76], [3, 0, 72], [5, 3, 74], [5, 5, 76], [6, 0, 70], [7, 3, 69], [7, 5, 73],
  [8, 0, 72], [9, 3, 76], [10, 0, 74], [10, 3, 70], [11, 0, 69], [13, 3, 79], [14, 0, 76], [14, 3, 73], [15, 0, 74],
];

/** [bar, step, steps held, note] */
const HORN_TUNE = [
  [0, 0, 3, 62], [0, 3, 2, 57], [0, 5, 1, 60], [1, 0, 3, 62], [1, 3, 3, 65], [2, 0, 3, 65], [2, 3, 2, 62], [2, 5, 1, 58], [3, 0, 5, 60],
  [4, 0, 3, 62], [4, 3, 2, 57], [4, 5, 1, 60], [5, 0, 3, 62], [5, 3, 3, 69], [6, 0, 3, 67], [6, 3, 3, 62], [7, 0, 5, 61],
  [8, 0, 3, 69], [8, 3, 2, 65], [8, 5, 1, 67], [9, 0, 3, 67], [9, 3, 3, 64], [10, 0, 3, 62], [10, 3, 2, 58], [10, 5, 1, 60], [11, 0, 5, 62],
  [12, 0, 3, 70], [12, 3, 3, 65], [13, 0, 3, 67], [13, 3, 3, 64], [14, 0, 2, 61], [14, 2, 1, 64], [14, 3, 3, 57], [15, 0, 5, 62],
];

/** Takes the edge off, and sets the loudest point. */
function polish(out: Samples, peak: number, bright: number): Samples {
  let v = out[out.length - 1];
  let top = 1e-9;
  for (let i = 0; i < out.length; i++) {
    v += (out[i] - v) * bright;
    out[i] = v;
    top = Math.max(top, Math.abs(v));
  }
  return out.map((s) => (s * peak) / top);
}

type Work = Generator<undefined, Samples>;

export const TRACKS = {
  /** Walking about: low strings, a choir a long way off, and a harp that is in no hurry. */
  explore: function* (): Work {
    const out = new Float32Array(LENGTH);
    for (const [bar, [bass, chord]] of CHORDS.entries()) {
      const t = bar * BAR;
      yield;
      note(out, BASS, bass, t, BAR * 0.9, 0.5);
      chord.forEach((n) => note(out, CHOIR, n, t, BAR * 0.8, 0.17));
    }
    for (const [bar, step, n] of HARP_TUNE) {
      yield;
      const t = bar * BAR + step * STEP;
      note(out, HARP, n, t, 1, 0.34);
      note(out, HARP, n, t + STEP * 2, 1, 0.1); // its echo
    }
    return polish(out, 0.6, 0.45);
  },

  /** Blades out: the same chords under short bows and drums. */
  fight: function* (): Work {
    const out = new Float32Array(LENGTH);
    for (const [bar, [bass, chord]] of CHORDS.entries()) {
      const t = bar * BAR;
      yield;
      [0, 12, 7, 12, 0, 7].forEach((up, k) => note(out, SPICCATO, bass + 12 + up, t + k * STEP, STEP * 0.7, k % 3 === 0 ? 0.5 : 0.32));
      drum(out, t, 130, 48, 0.5, 0.95, 0.7);
      drum(out, t + 3 * STEP, 130, 52, 0.42, 0.7, 0.7);
      for (const k of bar % 2 ? [2, 4, 5] : [2, 5]) drum(out, t + k * STEP, 230, 120, 0.16, 0.34, 1);
      if (bar % 4 === 3) chord.forEach((n) => note(out, HORN, n, t + 3 * STEP, STEP * 2.4, 0.13));
    }
    return polish(out, 0.75, 0.5);
  },

  /** The captain's own tune, on horns. */
  captain: function* (): Work {
    const out = new Float32Array(LENGTH);
    for (const [bar, [bass, chord]] of CHORDS.entries()) {
      const t = bar * BAR;
      yield;
      note(out, BASS, bass, t, BAR * 0.92, 0.42);
      [0, 0, 7, 12, 7, 0].forEach((up, k) => note(out, SPICCATO, bass + 12 + up, t + k * STEP, STEP * 0.6, k % 3 === 0 ? 0.5 : 0.3));
      chord.forEach((n) => note(out, CHOIR, n, t, BAR * 0.8, 0.12));
      drum(out, t, 120, 40, 0.75, 1.15, 0.8);
      drum(out, t + 2 * STEP, 130, 50, 0.4, 0.55, 0.6);
      drum(out, t + 3 * STEP, 120, 44, 0.6, 0.95, 0.8);
      for (const k of [1, 4, 5]) drum(out, t + k * STEP, 240, 125, 0.14, 0.34, 1);
      if (bar % 4 === 3) for (const k of [4.5, 5, 5.5]) drum(out, t + k * STEP, 180, 80, 0.24, 0.55, 1);
    }
    for (const [bar, step, held, n] of HORN_TUNE) {
      yield;
      note(out, HORN, n, bar * BAR + step * STEP, held * STEP * 0.88, 0.5);
      note(out, HORN, n - 12, bar * BAR + step * STEP, held * STEP * 0.88, 0.32);
    }
    return polish(out, 0.8, 0.5);
  },
} satisfies Record<string, () => Work>;

export type TrackName = keyof typeof TRACKS;
