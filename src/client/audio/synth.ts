/**
 * Every sound in the game, built from arithmetic: ringing modes for metal and
 * bone, filtered noise for cloth, blades and wind, formants for voices. Pure
 * functions that return samples, so they can be tested without a browser.
 */

export const RATE = 32000;
type Samples = Float32Array;

function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const blank = (seconds: number): Samples => new Float32Array(Math.ceil(seconds * RATE));

function noise(seconds: number, seed: number): Samples {
  const r = rng(seed);
  return blank(seconds).map(() => r() * 2 - 1);
}

type Curve = number | ((t: number) => number);
const at = (c: Curve, t: number) => (typeof c === 'number' ? c : c(t));

/** State-variable filter whose frequency may move. */
function filter(input: Samples, mode: 'low' | 'band' | 'high', freq: Curve, q = 0.8): Samples {
  const out = new Float32Array(input.length);
  let low = 0;
  let band = 0;
  for (let i = 0; i < input.length; i++) {
    const f = 2 * Math.sin((Math.PI * Math.min(at(freq, i / RATE), RATE / 7)) / RATE);
    // Two passes per sample keep it stable at high frequencies.
    for (let k = 0; k < 2; k++) {
      low += (f / 2) * band;
      const high = input[i] - low - band / q;
      band += (f / 2) * high;
      out[i] = mode === 'low' ? low : mode === 'band' ? band / q : high;
    }
  }
  return out;
}

const shape = (a: Samples, env: (t: number) => number): Samples => a.map((v, i) => v * env(i / RATE));
const decay = (seconds: number) => (t: number) => Math.exp((-6.9 * t) / seconds);

/** Struck solid: a set of modes, each with its own pitch, loudness and ring time. */
function modes(seconds: number, list: [freq: number, gain: number, ring: number][]): Samples {
  const out = blank(seconds);
  for (const [f, g, ring] of list) {
    if (f > RATE * 0.45) continue;
    const w = (2 * Math.PI * f) / RATE;
    const k = Math.exp(-6.9 / (ring * RATE));
    for (let i = 0, a = g; i < out.length && a > 1e-5; i++, a *= k) out[i] += a * Math.sin(w * i);
  }
  return out;
}

/** A pitch that falls, as a drum skin or a body hitting the floor does. */
function thump(seconds: number, from: number, to: number, ring: number): Samples {
  const out = blank(seconds);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t * 28))) / RATE;
    out[i] = Math.sin(phase) * decay(ring)(t);
  }
  return out;
}

function mix(seconds: number, ...parts: [samples: Samples, gain: number, start?: number][]): Samples {
  const out = blank(seconds);
  for (const [s, g, start = 0] of parts) {
    const offset = Math.round(start * RATE);
    for (let i = 0; i < s.length && i + offset < out.length; i++) out[i + offset] += s[i] * g;
  }
  return out;
}

/** Sets the loudest point and fades the last few milliseconds so nothing clicks. */
function finish(a: Samples, peak: number): Samples {
  let top = 1e-9;
  for (const v of a) top = Math.max(top, Math.abs(v));
  const tail = Math.min(a.length, Math.round(0.012 * RATE));
  return a.map((v, i) => ((v * peak) / top) * Math.min(1, (a.length - 1 - i) / tail) * Math.min(1, (i + 1) / 24));
}

/** Free-bar ratios with a slightly detuned twin for each, which makes steel shimmer. */
function steel(seconds: number, base: number, ring: number, bright: number): Samples {
  const list: [number, number, number][] = [];
  [1, 2.76, 5.4, 8.93].forEach((ratio, i) => {
    const g = bright ** i;
    list.push([base * ratio, g, ring / (1 + i * 0.7)], [base * ratio * 1.006, g * 0.6, (ring * 0.9) / (1 + i * 0.7)]);
  });
  return modes(seconds, list);
}

const burst = (seconds: number, seed: number, mode: 'low' | 'band' | 'high', freq: Curve, ring: number, q?: number) =>
  shape(filter(noise(seconds, seed), mode, freq, q), decay(ring));

function swoosh(seconds: number, low: number, high: number, seed: number): Samples {
  const bell = (t: number) => Math.sin(Math.PI * Math.min(1, t / seconds));
  const centre = (t: number) => low + (high - low) * bell(t) ** 2;
  // Twice through, or it is all hiss.
  return shape(filter(filter(noise(seconds, seed), 'band', centre, 1.6), 'band', centre, 1.3), (t) => bell(t) ** 2.2);
}

/** Many small knocks scattered over a stretch of time. */
function rattle(seconds: number, count: number, seed: number, low: number, high: number, ring: number, bunch = 1.6): Samples {
  const r = rng(seed);
  const out = blank(seconds);
  for (let k = 0; k < count; k++) {
    const start = Math.floor(r() ** bunch * (seconds - ring) * RATE);
    const f = low + (high - low) * r();
    const knock = modes(ring, [[f, 1, ring], [f * 2.3, 0.4, ring * 0.6], [f * 3.9, 0.2, ring * 0.4]]);
    const g = 0.35 + 0.65 * r();
    for (let i = 0; i < knock.length && start + i < out.length; i++) out[start + i] += knock[i] * g;
  }
  return out;
}

/** A throat: a rough buzz and breath pushed through three resonances. */
function voice(seconds: number, pitch: Curve, formants: [number, number, number], breath: number, rough: number, seed: number): Samples {
  const r = rng(seed);
  const src = blank(seconds);
  let phase = 0;
  let wobble = 0;
  for (let i = 0; i < src.length; i++) {
    wobble += ((r() * 2 - 1) * rough - wobble) * 0.004;
    phase = (phase + (at(pitch, i / RATE) * (1 + wobble * 6)) / RATE) % 1;
    src[i] = (1 - phase) ** 3 * 2 - 0.5 + (r() * 2 - 1) * breath;
  }
  for (let k = 0; k < 2; k++) src.set(filter(src, 'low', 2600));
  return mix(
    seconds,
    [filter(src, 'band', formants[0], 5), 1],
    [filter(src, 'band', formants[1], 7), 0.6],
    [filter(src, 'band', formants[2], 8), 0.22],
  );
}

const swell = (rise: number, seconds: number, power = 1.5) => (t: number) => Math.min(1, t / rise) * Math.max(0, 1 - t / seconds) ** power;

function bell(seconds: number, f: number): Samples {
  return shape(
    modes(seconds, [[f * 0.5, 0.7, seconds], [f, 1, seconds * 0.8], [f * 1.19, 0.5, seconds * 0.6], [f * 1.5, 0.35, seconds * 0.5], [f * 2, 0.4, seconds * 0.4], [f * 2.66, 0.15, seconds * 0.25]]),
    (t) => Math.min(1, t / 0.006),
  );
}

/** Makes the end run into the beginning by folding a tail back over the start. */
function loop(a: Samples, seconds: number): Samples {
  const n = Math.round(seconds * RATE);
  const over = a.length - n;
  const out = a.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    out[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k);
  }
  return out;
}

function level(a: Samples, peak: number): Samples {
  let top = 1e-9;
  for (const v of a) top = Math.max(top, Math.abs(v));
  return a.map((v) => (v * peak) / top);
}

function drums(): Samples {
  const beat = 60 / 84;
  const length = beat * 8;
  const n = Math.round(length * RATE);
  const out = new Float32Array(n);
  const deep = mix(0.7, [thump(0.7, 120, 46, 0.6), 1], [burst(0.12, 5, 'low', 700, 0.08), 0.5]);
  const tap = mix(0.25, [thump(0.25, 210, 96, 0.18), 0.6], [burst(0.08, 6, 'low', 1500, 0.05), 0.35]);
  const lay = (s: Samples, beats: number, g: number) => {
    const start = Math.round(beats * beat * RATE);
    for (let i = 0; i < s.length; i++) out[(start + i) % n] += s[i] * g; // tails wrap round
  };
  for (const b of [0, 1.5, 4, 5.5, 6]) lay(deep, b, b === 0 || b === 4 ? 1 : 0.7);
  for (const b of [2, 2.75, 3, 6.75, 7, 7.25, 7.5]) lay(tap, b, 0.6);
  return out;
}

const metalFeet = (seconds: number, seed: number) => rattle(seconds, 3, seed, 2300, 4300, 0.05, 1);

/** One-shot sounds. Several variants where a sound is heard over and over. */
export const SOUNDS = {
  swing: [1, 2, 3].map((s) => () => finish(swoosh(0.24, 420, 1500 + s * 130, s), 0.4)),
  swingAxe: [4, 5].map((s) => () => finish(swoosh(0.26, 320, 1100, s), 0.42)),
  swingHeavy: [6, 7].map((s) => () => finish(swoosh(0.42, 170, 760, s), 0.62)),
  hitFlesh: [1, 2, 3].map((s) => () => finish(mix(0.24, [thump(0.24, 190, 62, 0.16), 1], [burst(0.16, s, 'low', 1100, 0.09), 0.9], [burst(0.1, s + 9, 'band', 2100, 0.05, 1.2), 0.35]), 0.72)),
  hitBone: [1, 2, 3].map((s) => () => finish(mix(0.26, [rattle(0.2, 7, s, 900, 2300, 0.035, 2.2), 1], [thump(0.14, 420, 210, 0.07), 0.7], [burst(0.05, s, 'high', 1800, 0.03), 0.3]), 0.62)),
  hitArmour: [1, 2, 3].map((s) => () => finish(mix(0.5, [steel(0.5, 330 + s * 22, 0.32, 0.62), 0.7], [burst(0.06, s, 'high', 1600, 0.03), 0.6], [thump(0.2, 200, 90, 0.12), 0.7]), 0.6)),
  block: [1, 2, 3].map((s) => () => finish(mix(0.4, [modes(0.3, [[164, 1, 0.16], [271, 0.7, 0.13], [418, 0.5, 0.1], [655, 0.3, 0.07]]), 1], [steel(0.4, 540 + s * 30, 0.22, 0.5), 0.3], [burst(0.07, s, 'low', 2400, 0.04), 0.8]), 0.68)),
  guardBreak: [() => finish(mix(0.7, [thump(0.4, 230, 60, 0.3), 1], [burst(0.35, 3, 'low', 1800, 0.22), 0.9], [steel(0.7, 300, 0.45, 0.6), 0.5], [rattle(0.5, 9, 4, 500, 1500, 0.05), 0.5, 0.05]), 0.85)],
  parry: [0, 1].map((s) => () => finish(mix(1.5, [steel(1.5, 1040 + s * 55, 1.35, 0.72), 1], [steel(0.8, 1562, 0.7, 0.6), 0.4], [burst(0.05, 8 + s, 'high', 2600, 0.03), 0.9], [thump(0.16, 260, 110, 0.1), 0.6]), 0.8)),
  hurt: [0, 1].map((s) => () => finish(shape(voice(0.26, (t) => 142 - s * 14 - t * 130, [620, 1080, 2400], 0.5, 0.5, 11 + s), swell(0.015, 0.26, 1.2)), 0.5)),
  dieMan: [0, 1].map((s) => () => finish(mix(0.95, [shape(voice(0.6, (t) => 150 - s * 22 - t * 95, [590, 960, 2300], 0.7, 0.8, 21 + s), swell(0.02, 0.6, 1.1)), 0.8], [thump(0.35, 130, 52, 0.25), 1, 0.5], [burst(0.2, 23, 'low', 700, 0.14), 0.7, 0.5]), 0.6)),
  dieBones: [() => finish(mix(1.1, [rattle(1.05, 26, 31, 600, 2300, 0.045, 1.5), 1], [thump(0.2, 210, 90, 0.12), 0.6, 0.12]), 0.62)],
  dieArmour: [() => finish(mix(1.5, [shape(voice(0.5, (t) => 104 - t * 60, [420, 860, 2100], 0.6, 0.9, 41), swell(0.03, 0.5)), 0.5], [thump(0.5, 120, 44, 0.4), 1.1, 0.48], [steel(0.9, 240, 0.4, 0.66), 0.6, 0.48], [rattle(0.8, 11, 42, 700, 2600, 0.09, 1.3), 0.55, 0.52]), 0.78)],
  stepStone: [1, 2, 3, 4].map((s) => () => finish(mix(0.14, [burst(0.09, s, 'low', 1500 + s * 90, 0.045), 1], [thump(0.09, 150, 82, 0.05), 0.8], [metalFeet(0.12, s), 0.1]), 0.24)),
  stepWood: [1, 2, 3].map((s) => () => finish(mix(0.18, [modes(0.16, [[172 + s * 9, 1, 0.1], [318, 0.5, 0.07], [540, 0.25, 0.04]]), 1], [burst(0.06, s + 4, 'low', 1200, 0.03), 0.7], [metalFeet(0.12, s + 4), 0.08]), 0.27)),
  stepEarth: [1, 2, 3].map((s) => () => finish(mix(0.17, [burst(0.15, s + 8, 'low', 560, 0.1), 1], [burst(0.1, s + 12, 'band', 2400, 0.06, 1), 0.16], [metalFeet(0.1, s + 8), 0.05]), 0.24)),
  stepBone: [1, 2, 3].map((s) => () => finish(rattle(0.13, 3, s + 50, 900, 1900, 0.03, 1), 0.13)),
  stepHeavy: [1, 2, 3].map((s) => () => finish(mix(0.32, [thump(0.26, 118, 50, 0.18), 1], [burst(0.12, s + 60, 'low', 900, 0.07), 0.6], [rattle(0.28, 4, s + 60, 1100, 2900, 0.07, 1), 0.2]), 0.42)),
  roll: [1, 2].map((s) => () => finish(mix(0.5, [shape(filter(filter(noise(0.42, s + 65), 'low', 1300), 'band', 520, 1), swell(0.09, 0.42, 1.3)), 1], [thump(0.2, 140, 62, 0.14), 0.45, 0.16], [rattle(0.42, 7, s + 66, 1500, 3400, 0.05, 1), 0.16]), 0.42)),
  drink: [() => finish(mix(1, [thump(0.07, 900, 420, 0.05), 0.35], ...[0.24, 0.44, 0.63].map((at, i): [Samples, number, number] => [shape(filter(thump(0.13, 250 - i * 14, 470, 0.12), 'low', 900), (t) => Math.min(1, t / 0.02)), 0.9, at]), [burst(0.6, 88, 'band', 700, 0.5, 1), 0.12, 0.2]), 0.42)],
  heal: [() => finish(mix(1.3, [bell(1.2, 392), 0.6], [bell(1.2, 588), 0.4, 0.07]), 0.22)],
  swingBig: [1, 2].map((s) => () => finish(mix(0.4, [swoosh(0.36, 240, 1250, s + 80), 1], [shape(voice(0.2, (t) => 150 - t * 120, [600, 1040, 2300], 0.6, 0.5, 83 + s), swell(0.02, 0.2)), 0.35]), 0.62)),
  charged: [() => finish(steel(0.7, 1480, 0.55, 0.45), 0.2)],
  aim: [() => finish(mix(0.3, [rattle(0.2, 3, 91, 1300, 2100, 0.03, 1), 0.7], [shape(filter(noise(0.28, 92), 'band', (t) => 500 + t * 900, 6), swell(0.12, 0.28)), 0.5]), 0.26)],
  shot: [1, 2].map((s) => () => finish(mix(0.4, [modes(0.34, [[146 + s * 6, 1, 0.16], [293, 0.6, 0.11], [441, 0.35, 0.08], [760, 0.2, 0.05]]), 1], [burst(0.05, 93 + s, 'low', 2600, 0.03), 0.9], [swoosh(0.3, 700, 1700, 95 + s), 0.5, 0.03]), 0.6)),
  boltStopped: [1, 2].map((s) => () => finish(mix(0.24, [modes(0.2, [[310 + s * 24, 1, 0.09], [690, 0.4, 0.06]]), 1], [burst(0.05, 97 + s, 'low', 3000, 0.03), 0.8], [steel(0.2, 900, 0.12, 0.4), 0.15]), 0.4)),
  slam: [() => finish(mix(1.3, [thump(1.1, 118, 31, 0.8), 1.3], [burst(0.6, 101, 'low', (t) => 900 * Math.exp(-t * 7) + 90, 0.4), 1], [rattle(1.1, 16, 102, 250, 900, 0.05, 1.9), 0.28, 0.06]), 0.9)],
  crash: [() => finish(mix(1.2, [thump(0.7, 150, 40, 0.5), 1.1], [steel(1, 205, 0.5, 0.7), 0.6], [burst(0.4, 103, 'low', 1500, 0.24), 0.8], [rattle(1, 14, 104, 300, 1400, 0.06, 1.6), 0.4, 0.04]), 0.88)],
  roar: [() => finish(mix(1.5, [shape(voice(1.4, (t) => 74 + 26 * Math.sin(Math.min(1, t / 0.5) * Math.PI * 0.6) - t * 14, [430, 880, 2100], 0.75, 1.3, 105), swell(0.12, 1.4, 1)), 1], [thump(1.2, 70, 38, 1), 0.4]).map((v) => Math.tanh(v * 1.6)), 0.85)],
  alertMan: [0, 1].map((s) => () => finish(shape(voice(0.34, (t) => 128 + s * 18 + 50 * Math.sin(t * 9), [540, 1250, 2500], 0.35, 0.4, 71 + s), swell(0.03, 0.34)), 0.34)),
  alertBones: [() => finish(rattle(0.4, 9, 75, 700, 1600, 0.04, 1), 0.3)],
  alertArmour: [() => finish(mix(0.6, [steel(0.6, 210, 0.4, 0.5), 0.5], [shape(voice(0.5, 82, [380, 760, 2000], 0.8, 0.6, 77), swell(0.08, 0.5)), 0.7]), 0.4)],
  clear: [() => finish(mix(3, [bell(3, 196), 1], [bell(3, 294), 0.35, 0.02]), 0.4)],
  victory: [() => finish(mix(6, [bell(4, 196), 0.9], [bell(4, 247), 0.6, 0.55], [bell(4.5, 294), 0.7, 1.1], [bell(4, 392), 0.6, 1.75], [bell(4, 98), 0.6, 1.75]), 0.5)],
  defeat: [() => finish(mix(4.5, [bell(4.5, 82), 1], [bell(4, 97), 0.5, 0.05], [burst(2, 81, 'low', 130, 1.8), 1.2]), 0.55)],
  click: [() => finish(mix(0.06, [modes(0.06, [[880, 1, 0.03], [1420, 0.4, 0.02]]), 1]), 0.16)],
  drip: [0, 1].map((s) => () => finish(shape(modes(0.3, [[980 + s * 260, 1, 0.12], [1890 + s * 300, 0.35, 0.07]]), (t) => Math.min(1, t / 0.004)), 0.16)),
} satisfies Record<string, (() => Samples)[]>;

/** Sounds that run on without a seam. */
export const LOOPS = {
  wind: () => {
    const src = noise(13.5, 91);
    const gust = (t: number) => 0.5 + 0.28 * Math.sin((2 * Math.PI * t) / 6) + 0.2 * Math.sin((2 * Math.PI * t) / 4 + 1);
    const low = shape(filter(filter(src, 'low', 650), 'band', (t) => 230 + 260 * gust(t), 1.4), (t) => 0.35 + gust(t));
    return level(loop(low, 12), 0.5);
  },
  deep: () => level(loop(mix(9.5, [filter(filter(noise(9.5, 92), 'low', 130), 'low', 130), 1], [filter(noise(9.5, 93), 'band', 330, 3), 0.05]), 8), 0.5),
  fire: () => {
    const r = rng(94);
    const crackle = blank(6.5);
    for (let k = 0; k < 120; k++) {
      const start = Math.floor(r() * 6.4 * RATE);
      const pop = burst(0.02, 100 + k, 'band', 1300 + 2600 * r(), 0.004 + 0.012 * r(), 1.5);
      const g = r() ** 3;
      for (let i = 0; i < pop.length && start + i < crackle.length; i++) crackle[start + i] += pop[i] * g;
    }
    return level(loop(mix(6.5, [crackle, 1], [filter(noise(6.5, 95), 'low', 260), 0.32]), 6), 0.55);
  },
  drums: () => level(drums(), 0.8),
} satisfies Record<string, () => Samples>;

export type SoundName = keyof typeof SOUNDS;
export type LoopName = keyof typeof LOOPS;

/** The echo of a stone hall, for a convolver. */
export function echo(): Samples {
  return level(shape(filter(noise(1.9, 97), 'low', (t) => 5200 * Math.exp(-t * 2.2) + 500), (t) => decay(1.8)(t) * Math.min(1, t / 0.012)), 0.5);
}
