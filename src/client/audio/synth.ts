/**
 * Sounds built from arithmetic: ringing modes for metal and bone, filtered noise
 * for cloth, blades and wind, formants for voices. Pure functions that return
 * samples, so they can be tested without a browser. Swings, footsteps, gear and
 * the ambience are heard as they are here. The rest stand in for a recording
 * (see bank.ts) until it has come, or if it never does.
 */

export const RATE = 32000;
type Samples = Float32Array;

/** Which take is being made: it moves the noise about and, but for tuned things, the pitch. */
let take = 0;
let tune = 1;

function rng(seed: number): () => number {
  let s = (seed + take * 7919) | 0;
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
    const w = (2 * Math.PI * f * tune) / RATE;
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
    phase += (2 * Math.PI * tune * (to + (from - to) * Math.exp(-t * 28))) / RATE;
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
    phase = (phase + (at(pitch, i / RATE) * tune * (1 + wobble * 6)) / RATE) % 1;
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

/** Loose grains of noise: grit under a sole, or the rings of a mail shirt shifting. */
function grains(seconds: number, count: number, seed: number, low: number, high: number, length: number): Samples {
  const r = rng(seed);
  const out = blank(seconds);
  for (let k = 0; k < count; k++) {
    const start = Math.floor(r() * (seconds - length) * RATE);
    const grain = burst(length, seed * 31 + k, 'band', low + (high - low) * r(), length * 0.7, 2.2);
    const g = 0.3 + 0.7 * r();
    for (let i = 0; i < grain.length && start + i < out.length; i++) out[start + i] += grain[i] * g;
  }
  return out;
}

/** A booted step: the heel lands with the weight behind it, and the sole follows. */
function boot(seconds: number, seed: number, heel: number, toe: number, weight: number): Samples {
  return mix(
    seconds,
    [thump(0.125, 142 + seed % 7 * 4, 66, 0.064), weight],
    [burst(0.085, seed, 'low', heel, 0.045), 0.93],
    [burst(0.093, seed + 17, 'low', toe, 0.048), 0.52, 0.036 + (seed % 4) * 0.006],
    [shape(filter(noise(0.115, seed + 220), 'band', toe * 0.68, 1.1), swell(0.026, 0.115)), 0.19, 0.072],
  );
}

/* What is struck, and with what. Iron rings low, rough and briefly; bone cracks dry; flesh is dull and wet. */

/** A plate or a mail coat taking a blow. Its partials are out of tune with each other, as sheet iron's are, and die quickly. */
const plate = (seconds: number, f: number, ring: number): Samples =>
  modes(seconds, [[f, 1, ring], [f * 1.61, 0.8, ring * 0.75], [f * 2.63, 0.55, ring * 0.55], [f * 3.87, 0.4, ring * 0.4], [f * 5.71, 0.2, ring * 0.25]]);

type Target = 'flesh' | 'bone' | 'iron';
type Striker = 'edge' | 'blunt' | 'point' | 'fire';

/** The thing that is struck. */
function body(target: Target, s: number): [Samples, number, number?][] {
  if (target === 'flesh') return [[thump(0.2, 150 + s * 9, 58, 0.11), 0.9], [burst(0.14, s + 300, 'low', 850, 0.08), 0.8], [burst(0.07, s + 303, 'band', 1500, 0.04, 1.4), 0.3, 0.012]];
  if (target === 'bone') return [[burst(0.03, s + 310, 'band', 2300, 0.012, 1.1), 0.9], [modes(0.12, [[340 + s * 23, 1, 0.05], [610 + s * 31, 0.7, 0.035], [1170, 0.35, 0.022]]), 0.9], [rattle(0.18, 4, s + 313, 600, 1400, 0.025, 2.4), 0.55, 0.02], [thump(0.09, 260, 140, 0.05), 0.35]];
  return [[plate(0.4, 310 + s * 27, 0.2), 0.7], [burst(0.025, s + 320, 'high', 1900, 0.012), 0.55], [thump(0.14, 170, 85, 0.08), 0.6]];
}

/** What it is struck with. */
function blow(striker: Striker, target: Target, s: number): [Samples, number, number?][] {
  // Steel drawn across it: cloth and meat part with a wet hiss, iron shrieks briefly, bone is chopped.
  if (striker === 'edge')
    return target === 'iron'
      ? [[shape(filter(noise(0.16, s + 330), 'band', (t) => 3100 - 7000 * t, 3), swell(0.01, 0.16)), 0.45], [plate(0.25, 720 + s * 40, 0.09), 0.2]]
      : target === 'bone'
        ? [[burst(0.02, s + 333, 'high', 2600, 0.01), 0.8], [burst(0.05, s + 336, 'low', 1900, 0.025), 0.5]]
        : [[shape(filter(noise(0.11, s + 339), 'band', (t) => 2900 - 14000 * t, 1.3), swell(0.012, 0.11)), 0.55], [burst(0.12, s + 342, 'low', 1400, 0.07), 0.3, 0.03]];
  // Weight behind it: a heavier, lower blow, and things give under it.
  if (striker === 'blunt')
    return [[thump(0.26, target === 'iron' ? 120 : 108, 40, 0.17), 1.1], [burst(0.07, s + 345, 'low', target === 'iron' ? 1100 : 520, 0.045), 0.8], ...(target === 'bone' ? [[grains(0.2, 11, s + 348, 500, 1900, 0.018), 0.8, 0.008] as [Samples, number, number]] : [])];
  // A point going in: a sharp tick, and the shaft quivering after it.
  if (striker === 'point') return [[burst(0.012, s + 351, 'high', 3200, 0.006), 0.6], [modes(0.2, [[196 + s * 11, 1, 0.09], [523, 0.3, 0.05]]), 0.5, 0.008]];
  // Fire: it spits and sizzles against whatever it meets.
  return [[shape(filter(noise(0.35, s + 354), 'high', (t) => 2600 - 3000 * t), swell(0.02, 0.35, 2)), 0.3], [rattle(0.3, 9, s + 357, 900, 2600, 0.008, 1.5), 0.25]];
}

const struck = (striker: Striker, target: Target) => [0, 1, 2, 3].map((s) => () => finish(mix(0.45, ...body(target, s), ...blow(striker, target, s)), 0.66));

/* Each kind of foe has a throat of its own, or the want of one, and three takes of being hurt and of dying. */

type Throat = { pitch: number; formants: [number, number, number]; breath: number; rough: number };
const cry = (t: Throat, seconds: number, fall: number, s: number) =>
  shape(voice(seconds, (at) => t.pitch * (1 + (s % 3) * 0.06 - 0.06) - (at / seconds) * fall, t.formants, t.breath, t.rough, 400 + s * 7 + t.pitch), swell(0.018, seconds, 1.2));

const hurtBy = (t: Throat, more: (s: number) => [Samples, number, number?][] = () => []) =>
  [0, 1, 2].map((s) => () => finish(mix(0.45, [cry(t, 0.2 + s * 0.035, t.pitch * 0.3, s), 1], ...more(s)), 0.46));

/** A cry, and then the weight of them meeting the floor. */
const fallOf = (t: Throat, long: number, more: (s: number) => [Samples, number, number?][] = () => []) =>
  [0, 1, 2].map((s) => () =>
    finish(mix(long + 0.55, [cry(t, long + s * 0.06, t.pitch * 0.55, s + 3), 0.85], [thump(0.35, 118 + s * 9, 46, 0.24), 1, long * 0.8], [burst(0.2, 430 + s, 'low', 650, 0.13), 0.65, long * 0.8], ...more(s)), 0.62));

/** A frame of dry bones: no voice, only the knock of one against another, and a jaw clacking. */
const clatter = (s: number, count: number, seconds: number, low: number): Samples =>
  mix(seconds, [rattle(seconds, count, s + 440, low, low * 3.4, 0.04, 1.5), 1], [modes(0.05, [[1450 + s * 90, 1, 0.02]]), 0.7], [modes(0.05, [[1310 + s * 70, 1, 0.02]]), 0.6, 0.07]);
/** Harness and plate shifting. */
const harness = (s: number, f: number, seconds: number): Samples => mix(seconds, [plate(seconds, f + s * 19, seconds * 0.4), 0.6], [grains(seconds * 0.8, 14, s + 450, 1800, 4200, 0.014), 0.5, 0.02]);
/** Through an iron helm, only the low of a voice comes out. */
const helmed = (a: Samples): Samples => filter(a, 'low', 900, 1.6);
const gurgle = (s: number, seconds: number): Samples => shape(filter(noise(seconds, s + 460), 'band', (t) => 380 + 170 * Math.sin(t * 61 + s) + 90 * Math.sin(t * 23), 5), swell(0.05, seconds));

const MAN: Throat = { pitch: 132, formants: [610, 1050, 2400], breath: 0.5, rough: 0.6 };
const THIN: Throat = { pitch: 168, formants: [700, 1350, 2700], breath: 0.6, rough: 0.5 };
const DEEP: Throat = { pitch: 92, formants: [480, 880, 2150], breath: 0.55, rough: 0.9 };
const DROWNED: Throat = { pitch: 74, formants: [390, 760, 1900], breath: 0.9, rough: 1.3 };
const QUICK: Throat = { pitch: 196, formants: [760, 1500, 2850], breath: 0.7, rough: 0.4 };
const HOARSE: Throat = { pitch: 112, formants: [430, 1200, 2500], breath: 1.6, rough: 1.7 };

/** One-shot sounds, as first written. Every one of them is given at least three takes, below. */
const WRITTEN = {
  hurt_skeleton: [0, 1, 2].map((s) => () => finish(clatter(s, 6, 0.3, 700), 0.46)),
  die_skeleton: [0, 1, 2].map((s) => () => finish(mix(1.15, [clatter(s, 27, 1.1, 560), 1], [thump(0.2, 200, 90, 0.12), 0.55, 0.14 + s * 0.02]), 0.62)),
  hurt_bonecaller: hurtBy(HOARSE, (s) => [[clatter(s, 4, 0.2, 900), 0.45]]),
  die_bonecaller: fallOf(HOARSE, 0.9, (s) => [[clatter(s + 5, 18, 0.9, 640), 0.7, 0.55]]),
  hurt_bandit: hurtBy(MAN),
  die_bandit: fallOf(MAN, 0.55),
  hurt_crossbow: hurtBy(THIN),
  die_crossbow: fallOf(THIN, 0.5, (s) => [[rattle(0.3, 4, s + 470, 300, 900, 0.05, 1), 0.5, 0.5]]),
  hurt_deepminer: hurtBy(DEEP, (s) => [[harness(s, 560, 0.2), 0.28]]),
  die_deepminer: fallOf(DEEP, 0.6, (s) => [[rattle(0.4, 8, s + 660, 270, 950, 0.05, 1), 0.6, 0.4]]),
  hurt_magmahound: hurtBy({ ...QUICK, pitch: 139 }),
  die_magmahound: fallOf({ ...QUICK, pitch: 129 }, 0.52, (s) => [[grains(0.45, 24, s + 680, 1100, 4300, 0.03), 0.5, 0.2]]),
  hurt_crystalcrawler: hurtBy(THIN, (s) => [[harness(s, 1410, 0.25), 0.65]]),
  die_crystalcrawler: fallOf(THIN, 0.42, (s) => [[rattle(0.55, 18, s + 690, 1200, 4900, 0.08, 1.2), 0.9, 0.15]]),
  hurt_furnaceguard: hurtBy(DEEP, (s) => [[harness(s, 385, 0.26), 0.6]]),
  die_furnaceguard: fallOf(DEEP, 0.74, (s) => [[harness(s, 215, 0.7), 0.8, 0.55]]),
  hurt_sentinelstone: hurtBy({ ...DEEP, pitch: 75 }, (s) => [[rattle(0.23, 6, s + 720, 100, 340, 0.05, 1), 0.8]]),
  die_sentinelstone: fallOf({ ...DEEP, pitch: 70 }, 0.8, (s) => [[rattle(0.8, 23, s + 730, 110, 610, 0.1, 1), 1, 0.35]]),
  hurt_minerboss: hurtBy({ ...DEEP, pitch: 90 }, (s) => [[harness(s, 490, 0.35), 0.54]]),
  die_minerboss: fallOf({ ...DEEP, pitch: 88 }, 1, (s) => [[harness(s, 320, 0.8), 0.85, 0.6]]),
  hurt_kingdong: hurtBy({ ...DEEP, pitch: 72 }, (s) => [[harness(s, 190, 0.34), 0.65]]),
  die_kingdong: fallOf({ ...DEEP, pitch: 67 }, 1.25, (s) => [[thump(0.7, 105, 36, 0.6), 1, 0.88], [harness(s, 180, 0.85), 0.72, 0.93]]),
  hurt_sailor: hurtBy(DEEP),
  die_sailor: fallOf(DEEP, 0.65, (s) => [[gurgle(s, 0.4), 0.5, 0.35]]),
  hurt_thief: hurtBy(QUICK),
  die_thief: fallOf(QUICK, 0.4, (s) => [[grains(0.3, 14, s + 480, 3200, 6500, 0.02), 0.45, 0.4]]),
  hurt_armored: [0, 1, 2].map((s) => () => finish(mix(0.45, [helmed(cry(DEEP, 0.24, 30, s)), 1], [harness(s, 430, 0.3), 0.4]), 0.5)),
  die_armored: [0, 1, 2].map((s) => () => finish(mix(1.5, [helmed(cry(DEEP, 0.55, 45, s + 3)), 0.9], [thump(0.5, 118, 42, 0.4), 1.1, 0.45], [harness(s, 250, 0.8), 0.85, 0.45], [harness(s + 4, 410, 0.4), 0.45, 0.68 + s * 0.03]), 0.74)),
  hurt_warlord: hurtBy(DEEP, (s) => [[harness(s, 330, 0.25), 0.35]]),
  die_warlord: fallOf({ ...DEEP, pitch: 84 }, 1.1, (s) => [[harness(s, 210, 0.9), 0.7, 0.9]]),
  hurt_twin: [0, 1, 2].map((s) => () => finish(mix(0.45, [helmed(cry(MAN, 0.22, 35, s + 6)), 1], [plate(0.3, 520 + s * 40, 0.13), 0.35]), 0.5)),
  die_twin: fallOf({ ...MAN, pitch: 108 }, 0.8, (s) => [[plate(0.6, 190 + s * 14, 0.35), 0.6, 0.66], [harness(s, 360, 0.5), 0.5, 0.7]]),
  hurt_dutchman: hurtBy(DROWNED, (s) => [[gurgle(s, 0.3), 0.6]]),
  die_dutchman: fallOf(DROWNED, 1.5, (s) => [[gurgle(s + 3, 1.2), 0.8, 0.5], [burst(0.7, s + 490, 'low', 420, 0.5), 0.7, 1.3]]),
  hurt_mimic: [0, 1, 2].map((s) => () => finish(mix(0.4, [modes(0.25, [[190 + s * 22, 1, 0.09], [410, 0.6, 0.06]]), 0.9], [shape(filter(noise(0.3, s + 500), 'band', (t) => 260 + 700 * t + s * 40, 8), swell(0.04, 0.3)), 1.4]), 0.52)),
  die_mimic: [0, 1, 2].map((s) => () => finish(mix(1.2, [thump(0.5, 170, 50, 0.3), 1], [rattle(1, 24, s + 510, 230, 1200, 0.05, 1.8), 0.75], [shape(voice(0.7, (t) => 96 - t * 50 + s * 6, [500, 1350, 2700], 1, 1.6, 513 + s), swell(0.03, 0.7)), 0.5]), 0.72)),

  hitFleshEdge: struck('edge', 'flesh'),
  hitFleshBlunt: struck('blunt', 'flesh'),
  hitFleshPoint: struck('point', 'flesh'),
  hitFleshFire: struck('fire', 'flesh'),
  hitBoneEdge: struck('edge', 'bone'),
  hitBoneBlunt: struck('blunt', 'bone'),
  hitBonePoint: struck('point', 'bone'),
  hitBoneFire: struck('fire', 'bone'),
  hitIronEdge: struck('edge', 'iron'),
  hitIronBlunt: struck('blunt', 'iron'),
  hitIronPoint: struck('point', 'iron'),
  hitIronFire: struck('fire', 'iron'),
  /** A mimic, or anything else of boards. */
  hitWood: [0, 1, 2].map((s) => () => finish(mix(0.35, [modes(0.25, [[172 + s * 19, 1, 0.1], [384 + s * 11, 0.55, 0.06], [792, 0.25, 0.03]]), 1], [burst(0.04, s + 520, 'low', 2300, 0.02), 0.7]), 0.55)),
  /** A barrel or a box bursting: the boards crack and the pieces fall. */
  smash: [0, 1, 2].map((s) => () => finish(mix(0.9, [burst(0.05, s + 530, 'low', 3200, 0.025), 0.9], [modes(0.3, [[138 + s * 13, 1, 0.14], [305, 0.6, 0.09]]), 1], [grains(0.3, 26, s + 533, 500, 2600, 0.022), 0.9], [rattle(0.8, 9, s + 536, 240, 760, 0.07, 1), 0.55, 0.08]), 0.7)),

  // The local attacker's two-note release cue, above the quieter spatial weapon sounds.
  chargeReady: [0, 1, 2].map((i) => () => finish(mix(0.31,
    [modes(0.16, [[784, 1, 0.048], [1568, 0.21, 0.023]]), 0.8],
    [modes(0.25, [[1175, 1, 0.078], [2350, 0.19, 0.04]]), 1, 0.042 + i * 0.003]), 0.45)),
  chargedSword: [0, 1, 2].map((s) => () => finish(mix(0.42, [shape(filter(noise(0.26, s + 540), 'band', (t) => 420 + 380 * t + 90 * Math.sin(t * 190), 4), swell(0.1, 0.26)), 1], [thump(0.14, 105, 62, 0.09), 0.8, 0.2], [burst(0.03, s + 543, 'low', 1300, 0.015), 0.35, 0.2]), 0.34)),
  chargedMace: [0, 1, 2].map((s) => () => finish(mix(0.45, [shape(filter(noise(0.3, s + 550), 'band', (t) => 300 + 260 * t + 70 * Math.sin(t * 160), 4), swell(0.12, 0.3)), 1], [thump(0.2, 88, 46, 0.14), 1, 0.22], [grains(0.1, 5, s + 553, 1400, 2600, 0.012), 0.2, 0.22]), 0.36)),
  chargedBow: [0, 1, 2].map((s) => () => finish(mix(0.5, [shape(filter(noise(0.4, s + 560), 'band', (t) => 260 + 420 * t + 110 * Math.sin(t * 95 + s), 9), swell(0.2, 0.4)), 1], [rattle(0.3, 5, s + 563, 380, 700, 0.02, 0.8), 0.25, 0.1]), 0.3)),
  chargedStaff: [0, 1, 2].map((s) => () => finish(mix(0.6, [shape(filter(noise(0.55, s + 570), 'low', (t) => 180 + 1100 * t), swell(0.3, 0.55)), 1], [rattle(0.45, 12, s + 573, 700, 1700, 0.009, 0.8), 0.25, 0.1]), 0.32)),

  swing: [
    () => finish(swoosh(0.22, 320, 1250, 1), 0.4),
    () => finish(swoosh(0.18, 430, 1600, 2), 0.36),
    () => finish(swoosh(0.27, 250, 1050, 3), 0.42),
    () => finish(mix(0.25, [swoosh(0.23, 300, 1400, 120), 1], [swoosh(0.16, 120, 420, 121), 0.7, 0.04]), 0.4),
    () => finish(mix(0.23, [swoosh(0.19, 500, 1750, 122), 1], [grains(0.1, 6, 123, 900, 2200, 0.014), 0.12]), 0.36),
    () => finish(mix(0.28, [swoosh(0.25, 280, 1150, 124), 1], [burst(0.07, 125, 'band', 700, 0.05, 2), 0.18]), 0.4),
  ],
  /** The cut back the other way. */
  swingBack: [
    () => finish(swoosh(0.2, 520, 1450, 126), 0.36),
    () => finish(swoosh(0.23, 390, 1700, 127), 0.37),
    () => finish(mix(0.27, [swoosh(0.15, 340, 1100, 128), 0.7], [swoosh(0.19, 560, 1650, 129), 1, 0.07]), 0.38),
    () => finish(mix(0.24, [swoosh(0.21, 460, 1300, 130), 1], [swoosh(0.13, 140, 500, 131), 0.6, 0.06]), 0.38),
  ],
  swingAxe: [() => finish(swoosh(0.26, 320, 1100, 4), 0.42), () => finish(swoosh(0.31, 250, 900, 5), 0.45), () => finish(swoosh(0.22, 400, 1320, 126), 0.4)],
  swingHeavy: [() => finish(swoosh(0.42, 170, 760, 6), 0.62), () => finish(swoosh(0.48, 140, 620, 7), 0.66), () => finish(swoosh(0.36, 220, 900, 127), 0.56)],
  block: [1, 2, 3].map((s) => () => finish(mix(0.4, [modes(0.3, [[164, 1, 0.16], [271, 0.7, 0.13], [418, 0.5, 0.1], [655, 0.3, 0.07]]), 1], [steel(0.4, 540 + s * 30, 0.22, 0.5), 0.3], [burst(0.07, s, 'low', 2400, 0.04), 0.8]), 0.68)),
  guardBreak: [() => finish(mix(0.7, [thump(0.4, 230, 60, 0.3), 1], [burst(0.35, 3, 'low', 1800, 0.22), 0.9], [steel(0.7, 300, 0.45, 0.6), 0.5], [rattle(0.5, 9, 4, 500, 1500, 0.05), 0.5, 0.05]), 0.85)],
  // A blade turned aside: iron biting iron, a hard clank and a scrape as it slides off.
  parry: [0, 1, 2].map((s) => () => finish(mix(0.7, [plate(0.6, 470 + s * 43, 0.34), 1], [plate(0.3, 1130 + s * 61, 0.15), 0.45, 0.006], [burst(0.03, 8 + s, 'high', 2200, 0.016), 0.9], [thump(0.16, 210, 90, 0.1), 0.7], [shape(filter(noise(0.22, 640 + s), 'band', (t) => 2600 - 5200 * t, 5), swell(0.02, 0.22)), 0.3, 0.03]), 0.8)),
  hurt: [0, 1].map((s) => () => finish(shape(voice(0.26, (t) => 142 - s * 14 - t * 130, [620, 1080, 2400], 0.5, 0.5, 11 + s), swell(0.015, 0.26, 1.2)), 0.5)),
  dieBones: [() => finish(mix(1.1, [rattle(1.05, 26, 31, 600, 2300, 0.045, 1.5), 1], [thump(0.2, 210, 90, 0.12), 0.6, 0.12]), 0.62)],
  stepStone: [1, 2, 3, 4, 5, 6, 7, 8].map((s) => () => finish(mix(0.29,
    [boot(0.22, s, 1150 + s * 64, 1750, 0.68), 1],
    [modes(0.22, [[370 + s * 8, 1, 0.04], [810, 0.28, 0.025]]), 0.15, 0.006],
    [grains(0.12, 5, s + 130, 1650, 3400, 0.012), 0.15, 0.067]), 0.24)),
  stepWood: [1, 2, 3, 4, 5, 6, 7, 8].map((s) => () => finish(mix(0.32,
    [modes(0.27, [[102 + s * 4, 1, 0.085], [211 + s * 6, 0.45, 0.06], [380, 0.18, 0.04]]), 0.36, 0.005],
    [boot(0.24, s + 11, 920, 1470, 0.46), 1],
    [burst(0.13, s + 60, 'band', 570 + s * 29, 0.075, 3), 0.16, 0.076]), 0.245)),
  stepEarth: [1, 2, 3, 4, 5, 6, 7, 8].map((s) => () => finish(mix(0.29,
    [boot(0.22, s + 22, 530, 790, 0.49), 1],
    [grains(0.18, 23, s + 140, 610, 3200, 0.017), 0.32, 0.025],
    [burst(0.14, s + 81, 'band', 740, 0.07, 0.75), 0.24, 0.062]), 0.21)),
  stepBone: [1, 2, 3].map((s) => () => finish(rattle(0.13, 3, s + 50, 900, 1900, 0.03, 1), 0.13)),
  /** Over the boots: what each of the four wears, heard as they walk. */
  gearKnight: [1, 2, 3, 4].map((s) => () => finish(mix(0.2, [grains(0.14, 16, s + 150, 3000, 6200, 0.012), 1], [burst(0.05, s + 154, 'band', 1100, 0.03, 1.5), 0.25]), 0.14)),
  gearPaladin: [1, 2, 3, 4].map((s) => () => finish(mix(0.26, [shape(filter(steel(0.2, 420 + s * 37, 0.06, 0.45), 'low', 1800), (t) => Math.min(1, t / 0.004)), 0.5], [burst(0.08, s + 160, 'band', 900, 0.05, 2), 0.9], [grains(0.18, 9, s + 164, 2400, 4800, 0.014), 0.7, 0.03]), 0.17)),
  gearMage: [1, 2, 3, 4].map((s) => () => finish(shape(filter(noise(0.22, s + 170), 'band', (t) => 650 + s * 60 + t * 1800, 0.9), swell(0.07, 0.22)), 0.12)),
  gearArcher: [1, 2, 3, 4].map((s) => () => finish(mix(0.2, [shape(filter(noise(0.14, s + 180), 'band', 480 + s * 45, 4), (t) => swell(0.03, 0.14)(t) * (0.55 + 0.45 * Math.sin(t * 310))), 1], [rattle(0.09, 2, s + 184, 520, 820, 0.025, 1), 0.3, 0.07]), 0.11)),
  stepHeavy: [1, 2, 3].map((s) => () => finish(mix(0.32, [thump(0.26, 118, 50, 0.18), 1], [burst(0.12, s + 60, 'low', 900, 0.07), 0.6], [rattle(0.28, 4, s + 60, 1100, 2900, 0.07, 1), 0.2]), 0.42)),
  roll: [1, 2].map((s) => () => finish(mix(0.5, [shape(filter(filter(noise(0.42, s + 65), 'low', 1300), 'band', 520, 1), swell(0.09, 0.42, 1.3)), 1], [thump(0.2, 140, 62, 0.14), 0.45, 0.16]), 0.42)),
  drink: [() => finish(mix(1, [thump(0.07, 900, 420, 0.05), 0.35], ...[0.24, 0.44, 0.63].map((at, i): [Samples, number, number] => [shape(filter(thump(0.13, 250 - i * 14, 470, 0.12), 'low', 900), (t) => Math.min(1, t / 0.02)), 0.9, at]), [burst(0.6, 88, 'band', 700, 0.5, 1), 0.12, 0.2]), 0.42)],
  heal: [() => finish(mix(1.3, [bell(1.2, 392), 0.6], [bell(1.2, 588), 0.4, 0.07]), 0.22)],
  swingBig: [1, 2].map((s) => () => finish(mix(0.4, [swoosh(0.36, 240, 1250, s + 80), 1], [shape(voice(0.2, (t) => 150 - t * 120, [600, 1040, 2300], 0.6, 0.5, 83 + s), swell(0.02, 0.2)), 0.35]), 0.62)),
  aim: [() => finish(mix(0.3, [rattle(0.2, 3, 91, 1300, 2100, 0.03, 1), 0.7], [shape(filter(noise(0.28, 92), 'band', (t) => 500 + t * 900, 6), swell(0.12, 0.28)), 0.5]), 0.26)],
  shot: [1, 2].map((s) => () => finish(mix(0.4, [modes(0.34, [[146 + s * 6, 1, 0.16], [293, 0.6, 0.11], [441, 0.35, 0.08], [760, 0.2, 0.05]]), 1], [burst(0.05, 93 + s, 'low', 2600, 0.03), 0.9], [swoosh(0.3, 700, 1700, 95 + s), 0.5, 0.03]), 0.6)),
  boltStopped: [1, 2].map((s) => () => finish(mix(0.24, [modes(0.2, [[310 + s * 24, 1, 0.09], [690, 0.4, 0.06]]), 1], [burst(0.05, 97 + s, 'low', 3000, 0.03), 0.8], [steel(0.2, 900, 0.12, 0.4), 0.15]), 0.4)),
  /** What is only heard if its recording cannot be had (see bank.ts): the same event, put together from the rest. */
  boneStopped: [1, 2, 3].map((s) => () => finish(rattle(0.13, 3, s + 50, 900, 1900, 0.03, 1), 0.2)),
  boneRise: [0, 1, 2].map((s) => () => finish(mix(1.1, [shape(filter(noise(0.8, s + 800), 'low', (t) => 260 + 500 * t), swell(0.3, 0.8)), 1], [clatter(s + 12, 18, 0.9, 420), 0.6, 0.1]), 0.42)),
  alertBeast: [0, 1, 2].map((s) => () => finish(shape(voice(0.55, (t) => 84 + s * 5 + 20 * Math.sin(t * 7), [430, 880, 2100], 0.9, 1.4, 810 + s), swell(0.07, 0.55)), 0.4)),
  hitStone: [0, 1, 2, 3].map((s) => () => finish(mix(0.45, [thump(0.18, 170 + s * 9, 70, 0.1), 1], [burst(0.09, s + 820, 'low', 1900, 0.05), 0.8], [grains(0.3, 14, s + 824, 600, 2600, 0.018), 0.5, 0.02]), 0.62)),
  entrance: [0, 1, 2].map((s) => () => finish(mix(4, [bell(4, 198), 0.9], [shape(voice(1.6, (t) => 63 + 22 * Math.sin(Math.min(1, t / 0.6) * Math.PI * 0.6) - t * 11, [370, 750, 1800], 0.75, 1.3, 830 + s), swell(0.14, 1.6, 1)), 1.1, 0.1], [thump(1.4, 62, 34, 1.1), 0.4, 0.1]), 0.75)),
  slam: [() => finish(mix(1.3, [thump(1.1, 118, 31, 0.8), 1.3], [burst(0.6, 101, 'low', (t) => 900 * Math.exp(-t * 7) + 90, 0.4), 1], [rattle(1.1, 16, 102, 250, 900, 0.05, 1.9), 0.28, 0.06]), 0.9)],
  crash: [() => finish(mix(1.2, [thump(0.7, 150, 40, 0.5), 1.1], [steel(1, 205, 0.5, 0.7), 0.6], [burst(0.4, 103, 'low', 1500, 0.24), 0.8], [rattle(1, 14, 104, 300, 1400, 0.06, 1.6), 0.4, 0.04]), 0.88)],
  roar: [() => finish(mix(1.5, [shape(voice(1.4, (t) => 74 + 26 * Math.sin(Math.min(1, t / 0.5) * Math.PI * 0.6) - t * 14, [430, 880, 2100], 0.75, 1.3, 105), swell(0.12, 1.4, 1)), 1], [thump(1.2, 70, 38, 1), 0.4]).map((v) => Math.tanh(v * 1.6)), 0.85)],
  alertMan: [0, 1].map((s) => () => finish(shape(voice(0.34, (t) => 128 + s * 18 + 50 * Math.sin(t * 9), [540, 1250, 2500], 0.35, 0.4, 71 + s), swell(0.03, 0.34)), 0.34)),
  alertBones: [() => finish(rattle(0.4, 9, 75, 700, 1600, 0.04, 1), 0.3)],
  alertArmour: [() => finish(mix(0.6, [steel(0.6, 210, 0.4, 0.5), 0.5], [shape(voice(0.5, 82, [380, 760, 2000], 0.8, 0.6, 77), swell(0.08, 0.5)), 0.7]), 0.4)],
  clear: [() => finish(mix(3, [bell(3, 196), 1], [bell(3, 294), 0.35, 0.02]), 0.4)],
  victory: [() => finish(mix(6, [bell(4, 196), 0.9], [bell(4, 247), 0.6, 0.55], [bell(4.5, 294), 0.7, 1.1], [bell(4, 392), 0.6, 1.75], [bell(4, 98), 0.6, 1.75]), 0.5)],
  defeat: [() => finish(mix(4.5, [bell(4.5, 82), 1], [bell(4, 97), 0.5, 0.05], [burst(2, 81, 'low', 130, 1.8), 1.2]), 0.55)],
  stepWater: [1, 2, 3, 4, 5, 6, 7, 8].map((s) => () => finish(mix(0.38,
    [burst(0.29, s + 110, 'band', (t) => 620 + 1250 * Math.exp(-t * 15), 0.14, 0.85), 0.95],
    [thump(0.12, 130 + s * 4, 64, 0.065), 0.42],
    [grains(0.24, 16 + s, s + 190, 1350, 5300, 0.014), 0.26, 0.05],
    [burst(0.17, s + 114, 'low', 540, 0.08), 0.64, 0.065]), 0.265)),
  chestOpen: [() => finish(mix(1.3, [modes(0.12, [[620, 1, 0.05], [1370, 0.6, 0.04], [2300, 0.3, 0.03]]), 0.7], [shape(filter(noise(0.7, 120), 'band', (t) => 330 + 260 * Math.sin(t * 5) + 60 * Math.sin(t * 57), 9), swell(0.2, 0.7)), 1.6, 0.08], [thump(0.24, 190, 74, 0.16), 0.8, 0.72], [modes(0.3, [[172, 1, 0.12], [318, 0.5, 0.08]]), 0.6, 0.72]), 0.5)],
  fragment: [() => finish(mix(2.4, [steel(2.2, 660, 1.9, 0.5), 0.5, 0.35], [bell(2, 440), 0.8, 0.35], [bell(2, 660), 0.6, 0.55], [rattle(0.2, 4, 121, 1800, 3600, 0.06, 1), 0.4, 0.3]), 0.42)],
  boon: [() => finish(mix(2.2, [bell(2, 294), 0.7], [bell(2, 440), 0.5, 0.12], [bell(2, 587), 0.4, 0.24]), 0.36)],
  denied: [() => finish(mix(0.4, [modes(0.2, [[210, 1, 0.08], [540, 0.5, 0.05]]), 1], [modes(0.2, [[190, 1, 0.08], [500, 0.5, 0.05]]), 0.8, 0.13], [rattle(0.3, 4, 122, 1400, 2600, 0.04, 1), 0.3]), 0.36)],
  gateOpen: [() => finish(mix(3, [steel(1, 180, 0.7, 0.6), 0.7], [thump(0.5, 130, 42, 0.4), 1], [shape(filter(noise(2.2, 123), 'band', (t) => 140 + 50 * Math.sin(t * 7) + 24 * Math.sin(t * 61), 7), swell(0.3, 2.2, 0.7)), 2.4, 0.35], [thump(0.7, 110, 36, 0.5), 1, 2.3], [rattle(1.6, 12, 124, 300, 1100, 0.07, 1), 0.3, 0.4]), 0.8)],
  barsFall: [() => finish(mix(1.9, [rattle(0.3, 9, 160, 900, 2200, 0.03, 0.4), 0.35], [steel(1.5, 118, 0.9, 0.7), 0.9, 0.2], [steel(1, 171, 0.6, 0.6), 0.5, 0.21], [thump(0.7, 140, 38, 0.45), 1.2, 0.2], [burst(0.3, 161, 'low', 1300, 0.16), 0.7, 0.2]), 0.8)],
  barsRise: [() => finish(mix(1.8, [rattle(1.4, 17, 162, 700, 1900, 0.045, 0.6), 0.8], [shape(filter(noise(1.4, 163), 'band', (t) => 210 + 40 * Math.sin(t * 40), 8), swell(0.2, 1.4)), 1.4], [thump(0.3, 150, 60, 0.2), 0.7, 1.35]), 0.5)],
  wallBreak: [() => finish(mix(1.8, [thump(0.8, 160, 38, 0.6), 1.2], [burst(0.7, 125, 'low', (t) => 1500 * Math.exp(-t * 6) + 160, 0.5), 1], [rattle(1.7, 34, 126, 240, 1300, 0.05, 2), 0.7, 0.03]), 0.85)],
  wallHit: [1, 2].map((s) => () => finish(mix(0.5, [thump(0.2, 240, 95, 0.12), 0.8], [burst(0.08, s + 127, 'high', 1500, 0.04), 0.5], [rattle(0.45, 9, s + 129, 500, 1700, 0.03, 1.8), 0.7, 0.03]), 0.45)),
  spikesUp: [1, 2].map((s) => () => finish(mix(0.5, [swoosh(0.12, 1800, 4200, s + 131), 0.6], [steel(0.45, 720 + s * 50, 0.3, 0.7), 0.6, 0.03], [modes(0.2, [[260, 1, 0.09], [610, 0.5, 0.06]]), 0.8, 0.02]), 0.42)),
  spikesWarn: [() => finish(rattle(0.45, 9, 133, 1300, 3000, 0.03, 1), 0.24)],
  bladePass: [1, 2].map((s) => () => finish(mix(0.8, [swoosh(0.75, 130, 640, s + 134), 1], [swoosh(0.4, 900, 2300, s + 136), 0.14, 0.18]), 0.42)),
  mimicWake: [() => finish(mix(0.9, [modes(0.2, [[240, 1, 0.1], [700, 0.6, 0.07]]), 0.9], [shape(voice(0.8, (t) => 96 + 90 * Math.sin(t * 5) + 14 * Math.sin(t * 90), [520, 1450, 2800], 0.9, 1.6, 138), swell(0.05, 0.8)), 1]).map((v) => Math.tanh(v * 1.7)), 0.7)],
  bite: [1, 2].map((s) => () => finish(mix(0.3, [modes(0.2, [[310 + s * 20, 1, 0.07], [880, 0.6, 0.05], [1600, 0.3, 0.03]]), 1, 0.08], [swoosh(0.14, 300, 1200, s + 139), 0.6]), 0.5)),
  riseUp: [() => finish(mix(1.3, [shape(filter(noise(1.1, 141), 'band', (t) => 380 + 1100 * Math.exp(-((t - 0.35) ** 2) * 14), 0.9), swell(0.3, 1.1)), 1.3], [shape(voice(0.7, (t) => 70 + 30 * t, [360, 720, 1900], 1.1, 1.4, 142), swell(0.2, 0.7)), 0.6, 0.25]), 0.55)],
  ghostGo: [() => finish(mix(1.3, [swoosh(1.2, 260, 1500, 143), 1], [shape(voice(1, (t) => 120 - t * 50, [500, 1000, 2300], 1.3, 1, 144), swell(0.3, 1)), 0.4]), 0.5)],
  ghostCome: [() => finish(mix(0.7, [swoosh(0.55, 300, 2100, 145), 1], [thump(0.3, 150, 50, 0.22), 0.8, 0.3]), 0.62)],
  anchorSwing: [() => finish(mix(1.5, [swoosh(0.7, 140, 700, 146), 1], [swoosh(0.7, 140, 760, 147), 1, 0.66], [rattle(1.4, 22, 148, 1200, 2800, 0.06, 1), 0.3]), 0.68)],
  anchorThrow: [() => finish(mix(1.1, [swoosh(0.4, 200, 1100, 149), 1], [rattle(1, 26, 150, 1100, 2700, 0.05, 1), 0.45, 0.05], [thump(0.35, 130, 44, 0.25), 0.8, 0.42]), 0.7)],
  cannons: [() => finish(mix(2.2, ...[0, 0.16, 0.37, 0.52].map((start, i): [Samples, number, number] => [mix(1.4, [thump(1.2, 90 - i * 6, 28, 0.9), 1.1], [burst(0.9, 151 + i, 'low', (t) => 620 * Math.exp(-t * 4) + 70, 0.6), 1]), 1 - i * 0.14, start])), 0.75)],
  exitOpen: [() => finish(mix(3.4, [modes(0.4, [[150, 1, 0.2], [290, 0.5, 0.1]]), 1], [thump(0.6, 120, 40, 0.4), 0.8, 0.5], [bell(3, 147), 0.7, 0.6], [bell(3, 220), 0.4, 0.75]), 0.55)],
  bowShot: [1, 2].map((s) => () => finish(mix(0.4, [modes(0.3, [[118 + s * 7, 1, 0.14], [237, 0.6, 0.09], [391, 0.25, 0.05]]), 1], [burst(0.04, 170 + s, 'high', 1900, 0.02), 0.5], [swoosh(0.32, 900, 2400, 172 + s), 0.7, 0.02]), 0.5)),
  bowBig: [() => finish(mix(0.6, [modes(0.4, [[92, 1, 0.2], [185, 0.7, 0.13], [310, 0.3, 0.07]]), 1.1], [burst(0.05, 175, 'high', 1700, 0.025), 0.6], [swoosh(0.45, 700, 3000, 176), 0.9, 0.02]), 0.68)],
  ember: [1, 2].map((s) => () => finish(mix(0.45, [swoosh(0.4, 260, 1100 + s * 90, 177 + s), 1], [rattle(0.4, 9, 179 + s, 900, 2600, 0.012, 1), 0.3], [thump(0.16, 170, 80, 0.1), 0.4]), 0.46)),
  // The warlock's: a low breath drawn through something hollow, with no fire in it.
  hex: [1, 2].map((s) => () => finish(mix(0.5, [shape(filter(noise(0.45, s + 600), 'band', (t) => 620 - 700 * t + s * 40, 3.5), swell(0.05, 0.45)), 1], [thump(0.3, 92, 44, 0.2), 0.6]), 0.4)),
  hexBig: [() => finish(mix(1.1, [shape(filter(noise(1, 610), 'band', (t) => 240 + 520 * t, 3), swell(0.5, 1)), 1], [shape(voice(0.9, (t) => 70 - t * 18, [380, 760, 1900], 1.4, 1.2, 612), swell(0.2, 0.9)), 0.5], [thump(0.5, 80, 36, 0.35), 0.8, 0.45]), 0.55)],
  // Earth giving way, and old bones knocking together as they stand.
  raiseDead: [0, 1, 2].map((s) => () => finish(mix(1.1, [shape(filter(noise(0.7, s + 620), 'low', (t) => 220 + 500 * t), swell(0.25, 0.7)), 1], [clatter(s + 9, 16, 0.8, 520), 0.55, 0.25], [shape(voice(0.8, () => 58 + s * 4, [420, 700, 1800], 1.2, 1.4, 624 + s), swell(0.2, 0.8)), 0.35]), 0.5)),
  // The abilities. A run behind a shield: harness going hard, boots, and the board humming with it.
  rush: [0, 1].map((s) => () => finish(mix(0.7, [harness(s, 360, 0.5), 1], [thump(0.16, 130, 60, 0.1), 0.8, 0.1], [thump(0.16, 122, 56, 0.1), 0.8, 0.3], [swoosh(0.5, 150, 620, s + 700), 0.8]), 0.5)),
  // Light coming down with some weight behind it.
  judge: [0, 1].map((s) => () => finish(mix(1.5, [thump(0.9, 112, 32, 0.6), 1.2], [burst(0.4, s + 704, 'low', 1300, 0.22), 0.8], [plate(1.2, 236 + s * 11, 0.7), 0.4, 0.02], [rattle(0.9, 13, s + 706, 260, 900, 0.05, 1.7), 0.3, 0.06]), 0.8)),
  // Several men's worth of breath, from the bottom of the chest.
  rally: [0, 1].map((s) => () => finish(mix(1.2, [shape(voice(0.85, (t) => 124 + s * 8 + 42 * Math.sin(Math.min(1, t / 0.6) * Math.PI * 0.7), [640, 1080, 2450], 0.5, 0.8, 708 + s), swell(0.06, 0.85, 1.1)), 1], [shape(voice(0.8, (t) => 93 + 30 * Math.sin(Math.min(1, t / 0.6) * Math.PI * 0.7), [560, 960, 2300], 0.7, 1, 710 + s), swell(0.09, 0.8)), 0.6, 0.03], [thump(0.3, 104, 48, 0.2), 0.6]), 0.62)),
  shelter: [() => finish(mix(2, [thump(0.4, 120, 50, 0.3), 0.9], [plate(1.2, 298, 0.7), 0.22, 0.02], [shape(voice(1.6, () => 98, [400, 780, 2100], 0.5, 0.4, 712), swell(0.4, 1.6)), 0.8, 0.1], [shape(voice(1.6, () => 147, [400, 820, 2200], 0.5, 0.4, 713), swell(0.5, 1.6)), 0.4, 0.15]), 0.44)],
  flame: [0, 1].map((s) => () => finish(mix(1.1, [shape(filter(noise(0.95, s + 714), 'low', (t) => 300 + 2300 * Math.exp(-((t - 0.18) ** 2) * 26)), swell(0.12, 0.95, 1.4)), 1], [thump(0.4, 112, 44, 0.28), 0.7], [rattle(0.9, 26, s + 716, 700, 2300, 0.014, 1.4), 0.28, 0.08]), 0.66)),
  // Water going to ice all at once, and the floor cracking under it.
  freeze: [() => finish(mix(1.6, [thump(0.4, 160, 46, 0.28), 1], [burst(0.9, 718, 'high', (t) => 1200 + 2600 * Math.exp(-t * 7), 0.4), 0.4], [grains(0.9, 60, 719, 1500, 5200, 0.02), 0.7, 0.02], [modes(0.5, [[388, 1, 0.12], [1011, 0.5, 0.08], [1730, 0.3, 0.05]]), 0.5, 0.05]), 0.6)],
  // A flight of them: the hiss, and then one after another into the floor.
  arrowRain: [0, 1].map((s) => () => finish(mix(2.5, [swoosh(0.7, 900, 2300, s + 720), 0.7], [swoosh(1.5, 1300, 2500, s + 722), 0.35, 0.4], ...Array.from({ length: 24 }, (_, i): [Samples, number, number] => [mix(0.16, [modes(0.14, [[250 + ((i * 97 + s * 31) % 170), 1, 0.05], [610 + ((i * 53) % 240), 0.4, 0.03]]), 1], [burst(0.03, i + 724 + s * 30, 'low', 2600, 0.015), 0.8]), 0.5 + 0.35 * ((i * 7) % 5) / 5, 0.24 + i * 0.082 + 0.03 * Math.sin(i * 5 + s)])), 0.5)),
  snareSet: [0, 1].map((s) => () => finish(mix(0.6, [rattle(0.3, 5, s + 780, 700, 1700, 0.04, 0.8), 0.6], [shape(filter(noise(0.26, s + 782), 'band', (t) => 500 + 900 * t, 7), swell(0.12, 0.26)), 0.8, 0.08], [modes(0.12, [[520 + s * 30, 1, 0.04], [1290, 0.5, 0.03]]), 0.8, 0.36], [thump(0.12, 150, 80, 0.07), 0.5, 0.36]), 0.36)),
  snareShut: [0, 1].map((s) => () => finish(mix(0.7, [plate(0.45, 410 + s * 37, 0.16), 1], [burst(0.035, s + 784, 'low', 3600, 0.018), 1], [thump(0.2, 170, 70, 0.12), 0.9], [rattle(0.5, 6, s + 786, 900, 2100, 0.04, 1.4), 0.4, 0.06]), 0.7)),
  // Breath drawn the wrong way, through more than one throat.
  harvest: [0, 1].map((s) => () => finish(mix(1.5, [shape(filter(noise(1.1, s + 788), 'band', (t) => 260 + 760 * t, 2.6), (t) => (t < 0.85 ? (t / 0.85) ** 1.6 : Math.max(0, 1 - (t - 0.85) / 0.25))), 1], [shape(voice(1, (t) => 62 + 34 * t + s * 4, [380, 700, 1850], 1.5, 1.4, 790 + s), (t) => Math.min(1, t / 0.7) * Math.min(1, (1 - t) / 0.15)), 0.6], [thump(0.45, 84, 36, 0.32), 0.9, 0.86]), 0.55)),
  dread: [() => finish(mix(2.1, [shape(voice(1.7, (t) => 58 - 10 * t + 3 * Math.sin(t * 31), [340, 690, 1700], 1.4, 1.8, 792), swell(0.14, 1.7, 1.2)), 1], [shape(voice(1.6, (t) => 82 - 16 * t, [420, 900, 2000], 1.6, 1.5, 793), swell(0.2, 1.6)), 0.5, 0.04], [shape(filter(noise(1.7, 794), 'low', (t) => 700 * Math.exp(-t * 2) + 110), swell(0.05, 1.7)), 0.8], [thump(0.8, 74, 30, 0.6), 1]).map((v) => Math.tanh(v * 1.4)), 0.7)],
  emberBig: [() => finish(mix(0.8, [swoosh(0.7, 130, 760, 182), 1], [rattle(0.7, 18, 183, 700, 2200, 0.014, 1), 0.3], [thump(0.3, 130, 50, 0.22), 0.7]), 0.62)],
  blast: [1, 2].map((s) => () => finish(mix(1.3, [thump(0.9, 128 + s * 6, 34, 0.65), 1.2], [burst(0.9, 184 + s, 'low', (t) => 2300 * Math.exp(-t * 6) + 130, 0.6), 1.1], [rattle(1.2, 30, 186 + s, 500, 2400, 0.016, 1.9), 0.3, 0.05]), 0.8)),
  ward: [() => finish(mix(1.2, [thump(0.3, 190, 70, 0.2), 0.8], [burst(0.7, 189, 'high', (t) => 1500 + 2400 * Math.exp(-t * 5), 0.4), 0.5], [rattle(1.1, 34, 190, 1900, 5200, 0.05, 2), 0.5], [steel(1, 880, 0.7, 0.35), 0.12]), 0.55)],
  kick: [1, 2].map((s) => () => finish(mix(0.24, [swoosh(0.18, 240, 900, 191 + s), 1], [thump(0.12, 160, 80, 0.08), 0.5, 0.1]), 0.42)),
  prayer: [() => finish(mix(2.6, [shape(voice(1.6, (t) => 98 + 4 * Math.sin(t * 5), [430, 860, 2300], 0.35, 0.3, 194), swell(0.35, 1.6)), 0.8], [shape(voice(1.6, (t) => 147 + 5 * Math.sin(t * 4.6), [430, 900, 2400], 0.35, 0.3, 195), swell(0.4, 1.6)), 0.5], [bell(2.4, 294), 0.5, 0.15], [bell(2.4, 440), 0.3, 0.25]), 0.46)],
  step: [1, 2].map((s) => () => finish(mix(0.5, [swoosh(0.4, 1700, 320, 196 + s), 0.9], [thump(0.22, 230, 60, 0.16), 0.6]), 0.42)),
  mace: [1, 2].map((s) => () => finish(mix(0.32, [swoosh(0.3, 210, 900, 198 + s), 1], [steel(0.2, 700 + s * 40, 0.08, 0.3), 0.05]), 0.46)),
  paper: [1, 2].map((s) => () => finish(mix(0.55, [shape(filter(noise(0.4, s + 160), 'band', (t) => 2600 + 1500 * Math.sin(t * 21 + s), 0.8), (t) => swell(0.05, 0.4)(t) * (0.45 + 0.55 * Math.abs(Math.sin(t * 47 + s)))), 1], [burst(0.08, s + 163, 'high', 2200, 0.05), 0.5, 0.3]), 0.24)),
  // Something with steel and leather in it, landing on stone.
  spoils: [1, 2].map((s) => () => finish(mix(0.7, [steel(0.5, 720 + s * 90, 0.35, 0.5), 0.6, 0.02], [thump(0.16, 190, 90, 0.09), 0.7], [rattle(0.45, 6, s + 170, 900, 2600, 0.05, 1.6), 0.55, 0.05]), 0.32)),
  // Two strokes on a war drum, a low chord from the men, and one bell under it.
  levelUp: [() => finish(mix(2.8, [thump(0.7, 104, 40, 0.42), 1.1], [thump(0.8, 92, 36, 0.5), 1.2, 0.32], [shape(voice(1.9, (t) => 98 + 1.5 * Math.sin(t * 5), [420, 820, 2200], 0.3, 0.35, 660), swell(0.4, 1.9)), 0.7, 0.36], [shape(voice(1.9, (t) => 147 + 2 * Math.sin(t * 4.7), [420, 860, 2300], 0.3, 0.35, 661), swell(0.45, 1.9)), 0.45, 0.4], [bell(2.4, 147), 0.45, 0.34]), 0.5)],
  treasure: [() => finish(mix(2.2, [bell(2, 392), 0.5, 0.18], [bell(1.8, 587), 0.35, 0.34]), 0.26)],
  take: [1, 2].map((s) => () => finish(mix(0.4, [shape(filter(noise(0.26, s + 174), 'band', (t) => 700 + 900 * t, 1), swell(0.07, 0.26)), 1], [rattle(0.2, 3, s + 176, 1500, 3000, 0.04, 1), 0.35, 0.08]), 0.28)),
  buckle: [1, 2].map((s) => () => finish(mix(0.5, [shape(filter(noise(0.22, s + 180), 'low', 1300, 0.8), swell(0.05, 0.22)), 0.9], [modes(0.2, [[1240 + s * 60, 1, 0.07], [2380, 0.5, 0.05]]), 0.5, 0.17], [steel(0.3, 900, 0.2, 0.4), 0.25, 0.19]), 0.32)),
  // A few coins dropped into a purse.
  coins: [1, 2, 3].map((s) => () => finish(mix(0.5, ...[0, 0.05, 0.09, 0.16].map((start, i): [Samples, number, number] => [steel(0.3, 2100 + ((i * 397 + s * 211) % 900), 0.16, 0.45), 0.8 - i * 0.13, start]), [rattle(0.3, 5, s + 200, 2600, 4600, 0.03, 1.4), 0.4]), 0.3)),
  thunder: [1, 2].map((s) => () => finish(mix(1.1, [burst(0.09, 204 + s, 'high', 1400, 0.05), 1.1], [rattle(0.22, 14, 206 + s, 900, 3800, 0.012, 1.4), 0.7], [burst(1, 208 + s, 'low', (t) => 900 * Math.exp(-t * 6) + 90, 0.6), 1, 0.02], [thump(0.6, 130, 36, 0.45), 0.7, 0.02]), 0.62)),
  steam: [1, 2].map((s) => () => finish(shape(filter(noise(0.8, 212 + s), 'high', (t) => 1500 + 1900 * Math.exp(-t * 4)), swell(0.03, 0.8, 1.8)), 0.4)),
  // The bells of the puzzle are this one, played at four pitches.
  toll: [() => finish(mix(3.2, [bell(3.1, 330), 1], [steel(0.5, 1240, 0.3, 0.4), 0.14], [burst(0.04, 216, 'low', 2600, 0.02), 0.5]), 0.55)],
  plate: [1, 2].map((s) => () => finish(mix(0.5, [thump(0.26, 150 + s * 8, 58, 0.18), 1], [shape(filter(noise(0.22, 217 + s), 'band', 480, 2), swell(0.03, 0.22)), 1.1], [modes(0.2, [[210, 1, 0.09], [472, 0.5, 0.06]]), 0.6, 0.12]), 0.5)),
  scrape: [1, 2].map((s) => () => finish(mix(0.75, [shape(filter(noise(0.6, 220 + s), 'band', (t) => 330 + 90 * Math.sin(t * 43 + s) + 60 * Math.sin(t * 131), 3), swell(0.08, 0.62, 0.9)), 1.6], [shape(filter(noise(0.6, 222 + s), 'low', 200), swell(0.1, 0.6)), 1.2], [thump(0.2, 130, 60, 0.14), 0.7, 0.52]), 0.55)),
  solved: [() => finish(mix(3, ...[294, 370, 440, 587].map((f, i): [Samples, number, number] => [bell(2.2, f), 0.75 - i * 0.08, i * 0.14]), [thump(0.5, 120, 45, 0.35), 0.5]), 0.46)],
  undone: [() => finish(mix(1.6, [bell(1.5, 139), 0.9], [bell(1.4, 147), 0.8, 0.03], [rattle(1, 12, 224, 500, 1300, 0.05, 1.3), 0.35, 0.2]), 0.46)],
  curse: [() => finish(mix(2.4, [bell(2.3, 98), 0.8], [bell(2.2, 104), 0.7, 0.05], [shape(voice(1.6, (t) => 66 - t * 9, [360, 700, 1900], 1.1, 1.2, 225), swell(0.4, 1.6)), 0.9, 0.15]), 0.6)],
  click: [() => finish(mix(0.06, [modes(0.06, [[880, 1, 0.03], [1420, 0.4, 0.02]]), 1]), 0.16)],
  drip: [0, 1].map((s) => () => finish(shape(modes(0.3, [[980 + s * 260, 1, 0.12], [1890 + s * 300, 0.35, 0.07]]), (t) => Math.min(1, t / 0.004)), 0.16)),
} satisfies Record<string, (() => Samples)[]>;

export type SoundName = keyof typeof WRITTEN;

/** How far each further take of a thing is pitched from the first. */
const TUNES = [1, 0.93, 1.065];
/** These are played at pitches that have to be told apart by ear, so no take of them is tuned away. */
const PITCHED: ReadonlySet<SoundName> = new Set(['toll']);

function again(make: () => Samples, n: number, tuned: boolean): () => Samples {
  return () => {
    [take, tune] = [n, tuned ? TUNES[n % TUNES.length] : 1];
    try {
      return make();
    } finally {
      [take, tune] = [0, 1];
    }
  };
}

/** Never fewer than three of anything: the ear soon knows a sound it has heard twice over. */
export const SOUNDS = Object.fromEntries(
  (Object.entries(WRITTEN) as [SoundName, (() => Samples)[]][]).map(([name, list]) => [
    name,
    list.length >= 3 ? list : Array.from({ length: 3 }, (_, i) => (i < list.length ? list[i] : again(list[i % list.length], i, !PITCHED.has(name)))),
  ]),
) as Record<SoundName, (() => Samples)[]>;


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
} satisfies Record<string, () => Samples>;

export type LoopName = keyof typeof LOOPS;

/** The echo of a stone hall, for a convolver. */
export function echo(): Samples {
  return level(shape(filter(noise(1.9, 97), 'low', (t) => 5200 * Math.exp(-t * 2.2) + 500), (t) => decay(1.8)(t) * Math.min(1, t / 0.012)), 0.5);
}
