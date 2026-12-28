/**
 * The score, written out note by note and played on instruments made from
 * arithmetic: a drone, a men's choir, a bowed vielle, horns, bells and war drums.
 * Each level has a score of its own, in three pieces: walking about, a fight, and
 * its boss. The three run for the same sixteen slow bars, so that they can be
 * faded into one another at any moment. Each is a generator that stops for
 * breath, because working a whole piece out at once would hold up the game.
 */
export const MUSIC_RATE = 22050;
type Samples = Float32Array;
/** How many samples of a long pass are worked before stopping for breath. */
const BREATH = 1 << 17;

/** Four slow beats to a bar. */
const BEAT = 0.9;
const BAR = BEAT * 4;
const BARS = 16;
const LENGTH = Math.round(BAR * BARS * MUSIC_RATE);
const SIZE = 2048;

const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A steady trickle of noise, the same every time. */
function hiss(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    return s / 2 ** 31;
  };
}

interface Instrument {
  /** How loud the harmonic at this many hertz is, counting from the first. */
  tone(k: number, hz: number): number;
  attack: number;
  release: number;
  /** How far apart its voices are tuned, one voice to each entry. */
  voices: number[];
  vibrato: number;
  /** Breath or the rasp of a bow, against the loudness of the note. */
  noise: number;
}

/** The resonances of a mouth or of a wooden body: what makes a voice a voice and not an organ. */
const resonant = (peaks: [hz: number, width: number, gain: number][]) => (k: number, hz: number) =>
  peaks.reduce((sum, [at, width, gain]) => sum + gain / (1 + ((hz - at) / width) ** 2), 0.04) / k;

const OH: Instrument = { tone: resonant([[450, 110, 1], [800, 130, 0.6], [2600, 300, 0.12]]), attack: 0.7, release: 1.2, voices: [-0.006, 0, 0.0055], vibrato: 0.004, noise: 0.05 };
const AH: Instrument = { tone: resonant([[650, 130, 1], [1100, 160, 0.7], [2700, 300, 0.25]]), attack: 0.06, release: 0.35, voices: [-0.008, -0.002, 0.004, 0.009], vibrato: 0.005, noise: 0.08 };
const VIELLE: Instrument = { tone: resonant([[300, 150, 0.8], [700, 250, 0.7], [2300, 500, 0.35]]), attack: 0.22, release: 0.4, voices: [-0.0015, 0.0015], vibrato: 0.006, noise: 0.06 };
const LOWSTRINGS: Instrument = { tone: resonant([[180, 120, 1], [600, 250, 0.6], [1400, 500, 0.3]]), attack: 0.025, release: 0.1, voices: [-0.004, 0.004], vibrato: 0, noise: 0.1 };
const HORN: Instrument = { tone: resonant([[350, 220, 1], [750, 300, 0.8], [1500, 400, 0.3]]), attack: 0.09, release: 0.3, voices: [-0.003, 0.003], vibrato: 0.003, noise: 0.03 };
const DRONE: Instrument = { tone: resonant([[140, 120, 0.7], [520, 140, 0.5], [1250, 250, 0.35]]), attack: 1.5, release: 1.5, voices: [-0.0025, 0.002], vibrato: 0, noise: 0.02 };

const shapes = new Map<Instrument, Map<number, Samples>>();

/** One turn of the waveform an instrument makes at one pitch. */
function wave(on: Instrument, midi: number): Samples {
  let byNote = shapes.get(on);
  if (!byNote) shapes.set(on, (byNote = new Map()));
  let out = byNote.get(midi);
  if (out) return out;
  out = new Float32Array(SIZE + 1);
  const hz = pitch(midi);
  for (let k = 1; k <= 24 && k * hz < MUSIC_RATE * 0.42; k++) {
    const g = on.tone(k, k * hz);
    // Each harmonic starts somewhere of its own, or they pile up into a buzz.
    for (let i = 0; i <= SIZE; i++) out[i] += g * Math.sin((2 * Math.PI * k * i) / SIZE + k * k * 0.7);
  }
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  for (let i = 0; i <= SIZE; i++) out[i] /= top;
  byNote.set(midi, out);
  return out;
}

/** Adds a note. Whatever runs past the end of the piece wraps round to the start. */
function note(out: Samples, on: Instrument, midi: number, start: number, seconds: number, gain: number): void {
  const offset = Math.round(start * MUSIC_RATE);
  const n = Math.round((seconds + on.release) * MUSIC_RATE);
  const table = wave(on, midi);
  const step = (pitch(midi) * SIZE) / MUSIC_RATE;
  const rnd = hiss(offset + midi * 97);
  const at = on.voices.map((_, i) => (i * 617) % SIZE);
  let breath = 0;
  for (let i = 0; i < n; i++) {
    const t = i / MUSIC_RATE;
    const bend = on.vibrato ? 1 + on.vibrato * Math.min(1, t) * Math.sin(t * 29 + midi) : 1;
    let v = 0;
    for (let k = 0; k < at.length; k++) {
      at[k] = (at[k] + step * bend * (1 + on.voices[k])) % SIZE;
      v += table[at[k] | 0];
    }
    breath += (rnd() - breath) * 0.22;
    const env = Math.min(1, t / on.attack) * Math.min(1, (seconds + on.release - t) / on.release);
    out[(offset + i) % out.length] += (v / at.length + breath * on.noise) * env * gain;
  }
}

/** A great skin: a pitch that drops away, and the slap of the beater. */
function drum(out: Samples, start: number, from: number, to: number, ring: number, gain: number, slap: number): void {
  const offset = Math.round(start * MUSIC_RATE);
  const n = Math.round(ring * 1.4 * MUSIC_RATE);
  const rnd = hiss(offset * 7 + 13);
  let phase = 0;
  let skin = 0;
  for (let i = 0; i < n; i++) {
    const t = i / MUSIC_RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t * 30))) / MUSIC_RATE;
    skin += (rnd() - skin) * 0.25;
    out[(offset + i) % out.length] += gain * (Math.sin(phase) * Math.exp((-5 * t) / ring) + skin * slap * Math.exp(-t * 45));
  }
}

/** A cast bell, whose partials do not agree: that is what makes it sound like a death. */
function bell(out: Samples, start: number, midi: number, gain: number): void {
  const offset = Math.round(start * MUSIC_RATE);
  for (const [ratio, g, ring] of [[0.5, 0.8, 6], [1, 1, 4], [1.19, 0.7, 3], [1.5, 0.4, 2.2], [2, 0.5, 1.8], [2.74, 0.25, 1]]) {
    const w = (2 * Math.PI * pitch(midi) * ratio) / MUSIC_RATE;
    const fall = Math.exp(-5 / (ring * MUSIC_RATE));
    const n = Math.round(ring * MUSIC_RATE);
    for (let i = 0, a = g * gain; i < n; i++, a *= fall) out[(offset + i) % out.length] += a * Math.sin(w * i) * Math.min(1, i / 60);
  }
}

/** Wind in a stone passage, rising and falling a whole number of times so that it meets itself. */
function* wind(out: Samples, gain: number): Generator<undefined, void> {
  const rnd = hiss(4111);
  let [a, b] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    if (i % BREATH === 0) yield;
    const t = i / out.length;
    const open = 0.025 + 0.02 * Math.sin(2 * Math.PI * 3 * t);
    a += (rnd() - a) * open;
    b += (a - b) * open;
    out[i] += b * gain * (0.6 + 0.4 * Math.sin(2 * Math.PI * 5 * t + 1));
  }
}

/** A stone hall around it all: echoes that feed themselves, run round the loop twice so that the end rings into the start. */
function* hall(dry: Samples, wet: number): Generator<undefined, Samples> {
  const out = dry.slice();
  const n = dry.length;
  for (const delay of [0.0973, 0.1531, 0.2297].map((s) => Math.round(s * MUSIC_RATE))) {
    const line = new Float32Array(delay);
    let soft = 0;
    for (let i = 0, at = 0; i < n * 2; i++, at = (at + 1) % delay) {
      if (i % BREATH === 0) yield;
      const back = line[at];
      soft += (back - soft) * 0.4;
      line[at] = dry[i % n] + soft * 0.72;
      if (i >= n) out[i - n] += back * wet;
    }
  }
  return out;
}

/** Takes the edge off, and sets the loudest point. */
function polish(out: Samples, peak: number, bright: number): Samples {
  // Once round first, so that the filter arrives at the start as it left the end.
  let v = 0;
  for (let i = 0; i < out.length; i++) v += (out[i] - v) * bright;
  let top = 1e-9;
  for (let i = 0; i < out.length; i++) {
    v += (out[i] - v) * bright;
    out[i] = v;
    top = Math.max(top, Math.abs(v));
  }
  for (let i = 0; i < out.length; i++) out[i] *= peak / top;
  return out;
}

type Work = Generator<undefined, Samples>;
export type TrackName = 'explore' | 'fight' | 'captain';
export type Score = Record<TrackName, () => Work>;

/*
 * The first level, Dutches Dungeon: D in the old Phrygian mode, where the note a
 * half step above home (E flat) is what makes it ominous.
 */

/** The lowest note of each bar. */
const ROOTS = [38, 38, 39, 38, 38, 36, 34, 38, 43, 41, 39, 38, 34, 36, 39, 38];
/** [bar, beat, beats held, note]: a slow lament, sung by the vielle. */
const LAMENT = [
  [4, 0, 3, 62], [4, 3, 1, 63], [5, 0, 2, 60], [5, 2, 2, 58], [6, 0, 3, 58], [6, 3, 1, 60], [7, 0, 4, 57],
  [12, 0, 2, 65], [12, 2, 2, 63], [13, 0, 3, 64], [13, 3, 1, 60], [14, 0, 2, 63], [14, 2, 2, 58], [15, 0, 4, 62],
];
/** The boss's own tune, on horns. */
const WRATH = [
  [0, 0, 2, 50], [0, 2, 1, 51], [0, 3, 1, 50], [1, 0, 4, 56], [2, 0, 2, 51], [2, 2, 2, 55], [3, 0, 4, 50],
  [4, 0, 2, 57], [4, 2, 1, 58], [4, 3, 1, 57], [5, 0, 4, 55], [6, 0, 2, 53], [6, 2, 2, 51], [7, 0, 4, 50],
  [8, 0, 2, 62], [8, 2, 2, 58], [9, 0, 4, 60], [10, 0, 2, 58], [10, 2, 2, 63], [11, 0, 4, 62],
  [12, 0, 1, 65], [12, 1, 1, 63], [12, 2, 2, 62], [13, 0, 4, 60], [14, 0, 2, 63], [14, 2, 2, 56], [15, 0, 4, 62],
];

const DUTCHES: Score = {
  /** Walking about: a drone, wind, a far choir, a single vielle, and now and then a bell. */
  explore: function* () {
    const out = new Float32Array(LENGTH);
    yield* wind(out, 0.9);
    for (const [bar, root] of ROOTS.entries()) {
      const t = bar * BAR;
      note(out, DRONE, 38, t, BAR, 0.2);
      yield;
      note(out, DRONE, 45, t, BAR, 0.08);
      yield;
      // The choir comes and goes, two bars in every four.
      if (bar % 4 < 2) {
        note(out, OH, root + 12, t, BAR * 0.85, 0.2);
        note(out, OH, root + 19, t, BAR * 0.85, 0.11);
        yield;
      }
      if (bar % 2 === 0) {
        drum(out, t, 75, 36, 1.6, 0.3, 0.2);
        drum(out, t + BEAT * 0.55, 70, 34, 1.3, 0.18, 0.15);
      }
    }
    for (const [bar, beat, held, n] of LAMENT) {
      note(out, VIELLE, n, bar * BAR + beat * BEAT, held * BEAT * 0.92, 0.2);
      yield;
    }
    bell(out, 0, 50, 0.13);
    bell(out, 8 * BAR, 46, 0.1);
    return polish(yield* hall(out, 0.3), 0.55, 0.4);
  },

  /** Blades out: war drums in an uneven stride, low strings worrying at the half step, and men chanting. */
  fight: function* () {
    const out = new Float32Array(LENGTH);
    for (const [bar, root] of ROOTS.entries()) {
      const t = bar * BAR;
      const eighth = BEAT / 2;
      note(out, DRONE, root, t, BAR * 0.95, 0.16);
      yield;
      // Three, three and two.
      for (const k of [0, 3, 6]) drum(out, t + k * eighth, 110, 42, 0.7, k === 0 ? 0.95 : 0.7, 0.6);
      for (const k of bar % 2 ? [2, 5, 7] : [5]) drum(out, t + k * eighth, 190, 95, 0.22, 0.28, 0.9);
      [0, 0, 1, 0, 0, 0, 1, 3].forEach((up, k) => note(out, LOWSTRINGS, root + 12 + up, t + k * eighth, eighth * 0.55, k % 3 === 0 ? 0.3 : 0.19));
      yield;
      if (bar % 2 === 0) {
        for (const [k, up] of [[0, 0], [3, 1], [6, 0]]) note(out, AH, root + 12 + up, t + k * eighth, eighth * 1.6, 0.17);
        yield;
      }
    }
    return polish(yield* hall(out, 0.18), 0.72, 0.5);
  },

  /** The boss: everything at double the pace, the whole choir, horns, and the bell tolling over it. */
  captain: function* () {
    const out = new Float32Array(LENGTH);
    for (const [bar, root] of ROOTS.entries()) {
      const t = bar * BAR;
      const tick = BEAT / 4;
      note(out, DRONE, root, t, BAR * 0.95, 0.2);
      yield;
      for (let k = 0; k < 16; k++) {
        note(out, LOWSTRINGS, root + 12 + [0, 0, 1, 0][k % 4] + (k >= 12 ? 3 : 0), t + k * tick, tick * 0.6, k % 4 === 0 ? 0.34 : 0.2);
        if (k % 2 === 0) drum(out, t + k * tick, 115, 44, 0.42, k % 4 === 0 ? 1 : 0.55, 0.7);
        else if (k % 4 === 3) drum(out, t + k * tick, 230, 120, 0.14, 0.32, 1);
        if (k % 4 === 3) yield;
      }
      // The last bar of every four runs headlong into the next.
      if (bar % 4 === 3) for (let k = 8; k < 16; k++) drum(out, t + k * tick, 170, 70, 0.2, 0.3 + k * 0.03, 1);
      for (const beat of [0, 1.5, 3]) {
        note(out, AH, root + 12, t + beat * BEAT, BEAT * 0.45, 0.22);
        yield;
        note(out, AH, root + (bar % 2 ? 18 : 19), t + beat * BEAT, BEAT * 0.45, 0.15);
        yield;
      }
      if (bar % 2 === 0) bell(out, t, 50, 0.2);
    }
    for (const [bar, beat, held, n] of WRATH) {
      note(out, HORN, n, bar * BAR + beat * BEAT, held * BEAT * 0.9, 0.34);
      yield;
      note(out, HORN, n - 12, bar * BAR + beat * BEAT, held * BEAT * 0.9, 0.22);
      yield;
    }
    return polish(yield* hall(out, 0.12), 0.8, 0.62);
  },
};

/** By the number of the level. A level gets its own here when it is built. */
export const SCORES: Record<number, Score> = { 1: DUTCHES };
export const TRACKS: Score = SCORES[1];
