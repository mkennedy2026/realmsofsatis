/** Plays the sounds, recorded and synthesised: placed left or right of you, quieter with distance, echoing indoors. */
import { attackOf } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { ENEMIES } from '../../sim/data/enemies';
import type { AbilityKind } from '../../sim/data/skills';
import { Tile, tileAt, type Dungeon } from '../../sim/dungeon/types';
import { kitOf } from '../../sim/items';
import { dist } from '../../sim/math';
import type { EnemyTypeId, Entity, SimEvent, WorldState } from '../../sim/types';
import { settings } from '../settings';
import { BANK, SETS, type Cue, type SetName } from './bank';
import { MUSIC_RATE, TRACKS, type TrackName } from './music';
import type { Step } from '../world/view';
import { fetchSound, roomOf, Samples } from './samples';
import { echo, LOOPS, RATE, SOUNDS, type LoopName, type SoundName } from './synth';

const HEARING = 13; // metres
/** Healing less than this comes a little at a time, from a power, and goes without a chime. */
export const SIP = 12;
/** How the four bells of a puzzle are pitched, by their marks. */
const PITCHES = [1, 1.19, 1.335, 1.5];
const MAX_VOICES = 40;
/** The rate the rooms were made at. */
const ROOM_RATE = 48000;
/** How much of a room is left of a sound out of doors. */
const OPEN_AIR = 0.2;
/** Seconds after which a sound that had still to be opened comes too late to be worth hearing. */
const LATE = 0.3;

function resample(a: Float32Array, ratio: number): Float32Array {
  const out = new Float32Array(Math.floor((a.length - 1) * ratio));
  for (let i = 0; i < out.length; i++) {
    const at = i / ratio;
    const k = Math.floor(at);
    out[i] = a[k] + ((a[k + 1] ?? 0) - a[k]) * (at - k);
  }
  return out;
}

/** What is heard as each ability goes off. Those not here have been heard already, or are heard in what they do. */
const CALLS: Partial<Record<AbilityKind, SoundName>> = {
  judge: 'judge', shout: 'rally', shelter: 'shelter', hands: 'prayer', flame: 'flame', freeze: 'freeze', rain: 'arrowRain', snare: 'snareSet', frenzy: 'raiseDead', harvest: 'harvest', dread: 'dread',
};

/** What each foe is made of, which is what is heard when it is struck, and what is heard as it wakes. A mimic has already made itself heard. */
const FOES: Record<EnemyTypeId, { made: 'Bone' | 'Flesh' | 'Iron' | 'Stone' | 'Wood'; wakes?: SoundName }> = {
  skeleton: { made: 'Bone', wakes: 'alertBones' },
  bonecaller: { made: 'Bone', wakes: 'alertBones' },
  bandit: { made: 'Flesh', wakes: 'alertMan' },
  crossbow: { made: 'Flesh', wakes: 'alertMan' },
  thief: { made: 'Flesh', wakes: 'alertMan' },
  sailor: { made: 'Flesh', wakes: 'alertMan' },
  mimic: { made: 'Wood' },
  armored: { made: 'Iron', wakes: 'alertArmour' },
  twin: { made: 'Iron', wakes: 'alertArmour' },
  warlord: { made: 'Iron', wakes: 'alertArmour' },
  dutchman: { made: 'Iron', wakes: 'alertArmour' },
  deepminer: { made: 'Flesh', wakes: 'alertBeast' },
  magmahound: { made: 'Flesh', wakes: 'alertBeast' },
  crystalcrawler: { made: 'Stone', wakes: 'alertBeast' },
  sentinelstone: { made: 'Stone', wakes: 'scrape' },
  furnaceguard: { made: 'Iron', wakes: 'alertArmour' },
  minerboss: { made: 'Iron', wakes: 'alertBeast' },
  kingdong: { made: 'Iron', wakes: 'alertBeast' },
};
/** They roar as they fall, and need no roar over it. */
const ROARS: ReadonlySet<EnemyTypeId> = new Set(['minerboss', 'kingdong']);

/** Cues that answer a blow or a button, and must not be a moment late. A foe's own are opened when it is met. */
const PROMPT = (Object.keys(BANK) as SoundName[]).filter((n) =>
  /^(hit|charge|hex|ember|bow|alert|spikes)|^(click|block|guardBreak|parry|hurt|shot|aim|blast|flame|ward|freeze|thunder|judge|bite|take|coins|spoils|smash|boltStopped|boneStopped|dieBones|slam|crash|snareShut|denied|drink|heal)$/.test(n),
);
const setsOf = (names: readonly SoundName[]): SetName[] => names.flatMap((n) => BANK[n]?.set ?? []);

interface Ambience {
  gain: GainNode;
  pan: StereoPannerNode;
}

/** Whether a blow comes as an edge, a weight, a point or a flame. */
function strikerOf(e?: Entity): 'Edge' | 'Blunt' | 'Point' | 'Fire' {
  if (e?.kind === 'player' && e.action === 'skill' && CLASSES[e.classId].skill?.weapon === 'kick') return 'Blunt';
  if (e?.kind === 'player' && e.action === 'ability' && kitOf(e).ability?.kind === 'rush') return 'Blunt';
  const weapon = e?.kind === 'player' ? CLASSES[e.classId].weapon : e?.kind === 'enemy' ? ENEMIES[e.type].weapon : 'sword';
  return weapon === 'mace' ? 'Blunt' : weapon === 'bow' || weapon === 'crossbow' ? 'Point' : weapon === 'staff' ? 'Fire' : 'Edge';
}

const prays = (e?: Entity): boolean => e?.kind === 'player' && CLASSES[e.classId].flask.prayer !== undefined;
const isBossType = (type: EnemyTypeId): boolean => ENEMIES[type].boss === true;
const isBoss = (e?: Entity): boolean => e?.kind === 'enemy' && isBossType(e.type);

/** What is going on, as far as the music cares. none: the title screen. */
export type Mood = 'none' | TrackName;

export class Sound {
  /** How often each sound has been played. Handy for tests. */
  readonly played: Partial<Record<SoundName, number>> = {};
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private dry!: GainNode;
  private wet!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private samples!: Samples;
  /** The two stone rooms the recordings are heard in, once they have come. */
  private readonly rooms: Partial<Record<'hall' | 'vault', AudioNode>> = {};
  /** Foes whose sounds have been opened. */
  private readonly met = new Set<EnemyTypeId>();
  private readonly loops = new Map<LoopName, Ambience>();
  private readonly music = new Map<TrackName, GainNode>();
  /** Everything in the score goes through here, so that it has a volume of its own. */
  private score!: GainNode;
  /** Handy for tests. */
  mood: Mood = 'none';
  /** Spikes that have already rattled this time round. */
  private readonly warned = new Set<number>();
  /** Who is in the middle of a summons. */
  private readonly calling = new Set<number>();
  /** Boss entrances that have been sounded. */
  private readonly entrances = new Set<string>();
  private readonly lastAt = new Map<string, number>();
  private readonly lastTake = new Map<SoundName, number>();
  private voices = 0;
  private ear = { x: 0, y: 0 };
  private openAir = false;
  private nextDrip = 6;

  constructor(public dungeon: Dungeon) {}

  /** Browsers only allow sound after a click or key press, so this is called from one. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      this.build(new AudioContext());
    } catch (error) {
      console.warn('Playing without sound:', error); // the game matters more
      this.ctx = null;
    }
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 6;
    this.master.connect(limiter).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.2;
    const hall = ctx.createConvolver();
    hall.buffer = this.toBuffer(resample(echo(), ctx.sampleRate / RATE), ctx.sampleRate); // it must match the device
    this.wet.connect(hall).connect(this.master);
    this.score = ctx.createGain();
    this.score.connect(this.master);
    this.setVolume(settings.volume);
    this.setMusic(settings.music);
    void ctx.resume();
    this.samples = new Samples((data) => ctx.decodeAudioData(data));
    for (const room of ['hall', 'vault'] as const) void this.raise(room);
    this.samples.open(setsOf(PROMPT));
    this.samples.fetch(Object.keys(SETS) as SetName[]);
    // Prepared a few at a time so the first frame does not stall. What is recorded is only made if it is wanted.
    const names = (Object.keys(SOUNDS) as SoundName[]).filter((n) => !BANK[n]);
    // The first take of everything, then the loops, and the other takes after them.
    const most = Math.max(...names.map((n) => SOUNDS[n].length));
    const queue = Array.from({ length: most }, (_, take) => names.filter((n) => take < SOUNDS[n].length).map((n) => [n, take] as const)).flat();
    let looping = false;
    const prepare = () => {
      const until = performance.now() + 6;
      while (queue.length && performance.now() < until) this.load(...queue.shift()!);
      if (!looping && (queue[0]?.[1] ?? 1) > 0) {
        looping = true;
        this.startLoops();
      }
      if (queue.length) setTimeout(prepare, 8);
    };
    prepare();
  }

  /** Puts up one of the rooms the recordings are heard in. Without it they echo as everything else does. */
  private async raise(room: 'hall' | 'vault'): Promise<void> {
    const ctx = this.ctx!;
    try {
      const walls = ctx.createConvolver();
      walls.normalize = false;
      walls.buffer = await ctx.decodeAudioData(await fetchSound(`audio/room-${room}.mp3`));
      const send = ctx.createBiquadFilter();
      send.type = 'highpass';
      send.frequency.value = 120;
      const level = ctx.createGain();
      level.gain.value = ROOM_RATE / ctx.sampleRate; // the fewer samples there are of it, the less it adds up to
      send.connect(walls).connect(level).connect(this.master);
      this.rooms[room] = send;
    } catch (error) {
      console.warn(`The ${room} could not be put up:`, error);
    }
  }

  setVolume(v: number): void {
    if (this.ctx) this.master.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03);
  }

  setMusic(v: number): void {
    if (this.ctx) this.score.gain.setTargetAtTime(v * v * 0.8, this.ctx.currentTime, 0.05);
  }

  /** Falls silent while the page is hidden. */
  sleep(on: boolean): void {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  private toBuffer(samples: Float32Array, rate = RATE): AudioBuffer {
    const b = this.ctx!.createBuffer(1, samples.length, rate);
    b.getChannelData(0).set(samples);
    return b;
  }

  /** One take, made the first time it is wanted: making every take of a long sound at once would hold up a frame. */
  private load(name: SoundName, take: number): AudioBuffer {
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = []));
    return (list[take] ??= this.toBuffer(SOUNDS[name][take]()));
  }

  private startLoops(): void {
    const ctx = this.ctx!;
    const names = Object.keys(LOOPS) as LoopName[];
    const next = () => {
      const name = names.shift();
      if (!name) return this.writeMusic();
      const src = ctx.createBufferSource();
      src.buffer = this.toBuffer(LOOPS[name]());
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(gain).connect(pan).connect(this.dry);
      src.start();
      this.loops.set(name, { gain, pan });
      setTimeout(next, 30);
    };
    next();
  }

  /** Works the score out a few milliseconds at a time, then starts every track together so that they stay in step. */
  private writeMusic(): void {
    const left = Object.entries(TRACKS).map(([name, write]) => ({ name: name as TrackName, work: write() }));
    const ready: { name: TrackName; buffer: AudioBuffer }[] = [];
    const next = () => {
      const until = performance.now() + 5;
      while (left.length && performance.now() < until) {
        const step = left[0].work.next();
        if (step.done) ready.push({ name: left.shift()!.name, buffer: this.toBuffer(step.value, MUSIC_RATE) });
      }
      if (left.length) return void setTimeout(next, 12);
      const ctx = this.ctx!;
      const start = ctx.currentTime + 0.1;
      for (const { name, buffer } of ready) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(this.score);
        src.start(start);
        this.music.set(name, gain);
      }
    };
    next();
  }

  /** x, y: where it happened, in metres. Left out, it is heard everywhere (menus, bells). */
  play(name: SoundName, where?: { x: number; y: number }, gain = 1, pitch = 1): void {
    this.played[name] = (this.played[name] ?? 0) + 1;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.voices >= MAX_VOICES) return;
    let loud = gain;
    let side = 0;
    if (where) {
      const d = dist(where.x, where.y, this.ear.x, this.ear.y);
      if (d > HEARING) return;
      loud *= (1 - d / HEARING) ** 1.6;
      side = Math.max(-0.75, Math.min(0.75, (where.x - this.ear.x) / 8));
    }
    // The same sound twice within a few milliseconds only makes it harsh.
    const now = ctx.currentTime;
    if (now - (this.lastAt.get(name) ?? -1) < 0.025) return;
    this.lastAt.set(name, now);

    const made = () => this.sound(this.load(name, this.choose(name, SOUNDS[name].map((_, i) => i))), loud, side, pitch * (where ? 0.94 + Math.random() * 0.12 : 1));
    const cue = BANK[name];
    const come = cue ? this.samples.takes(cue.set) : [];
    if (!cue || !come.length) return made();
    // Each take is a performance of its own, so there is less need to bend it.
    const rate = pitch * cue.rate * (where ? 0.97 + Math.random() * 0.06 : 1);
    const take = this.samples.take(cue.set, this.choose(name, come));
    if (!(take instanceof Promise)) return take ? this.sound(take, loud * cue.gain, side, rate, cue, !!where) : made();
    void take.then((b) => {
      if (ctx.currentTime - now > LATE) return;
      if (b) this.sound(b, loud * cue.gain, side, rate, cue, !!where);
      else made();
    });
  }

  /** One of these takes, and never the same one twice running if there is another. */
  private choose(name: SoundName, takes: readonly number[]): number {
    const fresh = takes.length > 1 ? takes.filter((t) => t !== this.lastTake.get(name)) : takes;
    const take = fresh[Math.floor(Math.random() * fresh.length)];
    this.lastTake.set(name, take);
    return take;
  }

  /** cue: what it is a recording of, if it is one. placed: it is heard from somewhere, and so loses its echo out of doors. */
  private sound(buffer: AudioBuffer, loud: number, side: number, rate: number, cue?: Cue, placed = false): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = loud;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side;
    src.connect(g).connect(pan);
    pan.connect(this.dry);
    const { room, wet = 0 } = cue ? roomOf(cue.set) : { room: undefined };
    const walls = room && this.rooms[room];
    if (walls) {
      const send = ctx.createGain();
      send.gain.value = 10 ** (wet / 20) * (placed && this.openAir ? OPEN_AIR : 1);
      pan.connect(send).connect(walls);
    } else if (!cue || room) pan.connect(this.wet);
    this.voices++;
    src.onended = () => {
      this.voices--;
      pan.disconnect();
    };
    src.start();
  }

  /** Sounds a boss entrance. It may be asked for every frame, or again on coming back, and is heard once. */
  entrance(key: string): void {
    if (this.entrances.has(key)) return;
    this.entrances.add(key);
    this.play('entrance');
  }

  forgetEntrances(): void {
    this.entrances.clear();
  }

  handle(ev: SimEvent, state: WorldState, localActor?: number): void {
    const find = (id: number): Entity | undefined => state.players.find((p) => p.id === id) ?? state.enemies.find((e) => e.id === id) ?? state.servants.find((e) => e.id === id);
    const made = (e?: Entity) => (e?.kind === 'enemy' ? FOES[e.type].made : 'Flesh');

    switch (ev.type) {
      case 'swing': {
        const from = find(ev.actorId);
        const shape = from?.kind === 'enemy' && from.type === 'dutchman' ? attackOf(from).shape : undefined;
        if (shape) this.play(shape === 'whirl' ? 'anchorSwing' : 'anchorThrow', from);
        else if (ev.weapon === 'jaws') this.play('bite', from);
        else if (ev.weapon === 'bow') this.play('aim', from, 0.7);
        else if (ev.weapon === 'raise') this.play('raiseDead', from);
        else if (ev.weapon === 'staff' || ev.weapon === 'ward') break; // heard when it goes off
        else if (ev.weapon === 'kick' || ev.weapon === 'mace') this.play(ev.weapon, from, 0.9);
        else this.play(ev.weapon === 'crossbow' ? 'aim' : ev.weapon === 'heavy' ? 'swingBig' : ev.weapon === 'greatsword' ? 'swingHeavy' : ev.weapon === 'cutlass' || ev.weapon === 'hook' || ev.weapon === 'axe' ? 'swingAxe' : from?.kind === 'player' && from.combo % 2 === 0 ? 'swingBack' : 'swing', from, 0.8);
        break;
      }
      case 'hit': {
        const target = find(ev.targetId);
        if (ev.element) break; // a power is heard when it goes off, and burning and bleeding are not heard at all
        // What was struck, and with what.
        // A knight and a paladin go about in iron.
        const mailed = target?.kind === 'player' && (target.classId === 'knight' || target.classId === 'paladin');
        const of = made(target);
        if (of === 'Wood' || of === 'Stone') this.play(`hit${of}`, ev);
        else this.play(`hit${of === 'Flesh' && (ev.armored || mailed) ? 'Iron' : of}${strikerOf(find(ev.sourceId))}`, ev);
        if (target?.kind === 'player' && target.hp > 0) this.play('hurt', ev, 0.8);
        // And what it says about it, but not on top of its dying.
        else if (target?.kind === 'enemy' && target.hp > 0) this.play(`hurt_${target.type}`, ev, 0.65);
        break;
      }
      case 'block':
        this.play(ev.broken ? 'guardBreak' : 'block', ev);
        break;
      case 'roll': {
        const who = find(ev.actorId);
        this.play(who?.kind === 'player' && CLASSES[who.classId].roll.step ? 'step' : 'roll', ev);
        break;
      }
      case 'blast':
      case 'ward':
      case 'prayer':
        this.play(ev.type, ev);
        break;
      case 'raised':
        this.play('boon', ev);
        break;
      case 'kingSpecial':
        if (ev.kind === 'breath') {
          if (ev.phase === 'warn') this.play('emberBig', ev, 0.75, 0.62);
          if (ev.phase === 'active') this.play('rush', ev, 1.15, 0.49);
        } else if (ev.kind === 'chains') {
          if (ev.phase === 'warn') this.play('aim', ev, 0.8, 0.75);
          if (ev.phase === 'active') this.play('crash', ev, 0.7, 1.35);
        } else if (ev.kind === 'roof') {
          if (ev.phase === 'warn') this.play('roar', ev, 1.05, 0.63);
          if (ev.phase === 'active') this.play('crash', ev, 0.65, 0.76);
        } else if (ev.kind === 'drop') {
          if (ev.phase === 'warn') this.play('swingHeavy', ev, 0.8, 0.65);
          if (ev.phase === 'active') this.play('rush', ev, 1, 1.05);
        } else {
          if (ev.phase === 'warn') this.play('roar', ev, 0.78, 0.82);
          else if (ev.phase === 'active') this.play('rush', ev, 0.9, 0.72);
        }
        break;
      case 'ground':
        if (ev.kind === 'fissure' || ev.kind === 'tremor') this.play('crash', ev, 0.45, 0.65);
        break;
      case 'erupted':
        if (ev.kind === 'tremor') this.play('slam', ev, 0.75, 1.15);
        if (ev.kind === 'fissure') this.play('emberBig', ev, 0.65, 0.77);
        break;
      case 'slam':
      case 'crash':
        this.play(ev.type, ev);
        break;
      case 'enraged':
        this.play('roar', ev);
        break;
      case 'shot':
        this.play(ev.kind === 'axe' || ev.kind === 'bone' ? 'swingAxe' : ev.kind === 'wave' ? 'swingHeavy' : ev.kind === 'arrow' ? (ev.heavy ? 'bowBig' : 'bowShot') : ev.kind === 'ember' ? (ev.heavy ? 'emberBig' : 'ember') : ev.kind === 'hex' ? (ev.heavy ? 'hexBig' : 'hex') : 'shot', ev);
        break;
      case 'boltStopped':
        if (ev.kind === 'bone') this.play('boneStopped', ev);
        else if (ev.kind !== 'ember' && ev.kind !== 'hex' && ev.kind !== 'wave') this.play('boltStopped', ev);
        break;
      case 'readied': {
        const who = find(ev.actorId);
        // Those that are a movement are heard as it begins.
        if (ev.kind === 'rush') this.play('rush', who);
        else if (ev.kind === 'step') this.play('step', who, 1, 0.82);
        else if (ev.kind === 'spring') this.play('roll', who);
        else if (ev.kind === 'thrust' || ev.kind === 'judge') this.play('swingBig', who, 0.8, ev.kind === 'judge' ? 0.85 : 1);
        else if (ev.kind === 'rain') this.play('aim', who);
        return;
      }
      case 'ability': {
        const name = CALLS[ev.kind];
        if (name) this.play(name, ev);
        return;
      }
      case 'snapped':
        this.play('snareShut', ev);
        return;
      case 'charged': {
          if (ev.actorId === localActor) this.play('chargeReady');
        const who = find(ev.actorId);
        const weapon = who?.kind === 'player' ? CLASSES[who.classId].weapon : 'sword';
        this.play(({ sword: 'chargedSword', mace: 'chargedMace', bow: 'chargedBow', staff: 'chargedStaff' } as const)[weapon], who);
        break;
      }
      case 'smashed':
        this.play('smash', ev);
        break;
      case 'drink':
        // A prayer is heard when it is answered.
        if (!prays(find(ev.actorId))) this.play('drink', find(ev.actorId));
        break;
      case 'heal':
        if (ev.amount >= SIP && !prays(find(ev.actorId))) this.play('heal', find(ev.actorId));
        break;
      case 'parry':
        this.play('parry', ev, 1, ev.heavy ? 0.84 : 1);
        break;
      case 'death': {
        const dead = find(ev.actorId);
        if (dead?.kind === 'enemy' && isBoss(dead) && !ROARS.has(dead.type)) this.play('roar', ev, 0.8, 0.72);
        if (dead?.kind === 'enemy') this.play(`die_${dead.type}`, ev);
        else this.play('die_bandit', ev);
        break;
      }
      case 'alert': {
        const who = find(ev.actorId);
        const wakes = who?.kind === 'enemy' ? FOES[who.type].wakes : 'alertMan';
        if (isBoss(who)) this.play('roar', undefined, 0.8);
        else if (wakes) this.play(wakes, who, 0.9);
        break;
      }
      case 'rise':
        if (tileAt(this.dungeon, Math.floor(ev.x), Math.floor(ev.y)) === Tile.Water) this.play('riseUp', ev);
        else if (made(find(ev.actorId)) === 'Bone') this.play('boneRise', ev);
        break;
      case 'vanished':
        this.play('ghostGo', ev);
        break;
      case 'appear':
        this.play('ghostCome', ev);
        break;
      case 'broadside':
        this.play('cannons');
        break;
      case 'chestOpened':
        this.play('chestOpen', ev);
        break;
      case 'fragment':
      case 'boon':
      case 'denied':
        this.play(ev.type);
        break;
      case 'flask':
        this.play('take', ev);
        break;
      case 'note':
        this.play('paper');
        break;
      case 'mimic':
        this.play('mimicWake', ev);
        break;
      case 'barrierOpened':
        this.play(ev.kind === 'gate' ? 'gateOpen' : 'wallBreak', ev);
        break;
      case 'locked':
        this.play('barsFall');
        break;
      case 'unlocked':
        this.play('barsRise');
        break;
      case 'spark':
        this.play('thunder', { x: ev.toX, y: ev.toY }, 0.8);
        break;
      case 'burst':
        if (ev.kind === 'steam') this.play('steam', ev);
        else if (ev.kind === 'bone') this.play('dieBones', ev, 1.1, 0.9);
        else this.play(ev.kind === 'fire' ? 'blast' : ev.kind === 'ice' ? 'ward' : 'heal', ev, 0.7, ev.kind === 'ice' ? 1.25 : 1.1);
        break;
      case 'patch':
        if (ev.kind !== 'holy') this.play(ev.kind === 'fire' ? 'ember' : 'ward', ev, 0.4, 1.3);
        break;
      case 'smite':
        this.play('slam', ev, 0.4, 1.2);
        break;
      case 'coins':
        this.play('coins', ev, 0.8);
        break;
      case 'bought':
        this.play('coins');
        break;
      case 'relic':
        this.play('treasure', ev);
        break;
      case 'cursed':
        this.play('curse');
        break;
      case 'lifted':
        this.play('heal');
        break;
      case 'bled':
        this.play('hurt', find(ev.actorId));
        this.play('drip', find(ev.actorId), 1.2, 0.7);
        break;
      case 'drank':
        this.play('drink', ev);
        break;
      case 'lit':
        this.play('ember', ev, 0.9, 1.15);
        break;
      case 'rung':
        this.play('toll', undefined, 0.9, PITCHES[ev.mark]);
        break;
      case 'pressed':
        this.play('plate', ev);
        break;
      case 'released':
        this.play('plate', ev, 0.6, 1.25);
        break;
      case 'shoved':
        this.play('scrape', ev);
        break;
      case 'shown':
        this.play('spikesWarn', ev);
        this.play('spikesUp', ev, 0.7);
        break;
      case 'misstep':
        this.play('spikesUp', ev);
        break;
      case 'solved':
      case 'undone':
        this.play(ev.type);
        break;
      case 'escaped':
        this.play('step', ev, 1.1, 1.2);
        break;
      case 'explored':
        this.play('boon');
        break;
      case 'wallHit':
        this.play('wallHit', ev);
        break;
      case 'trap':
        this.play(ev.kind === 'spikes' ? 'spikesUp' : 'bladePass', ev, 0.8);
        break;
      case 'exitOpened':
        this.play('exitOpen');
        break;
      case 'roomCleared':
        this.play('clear');
        break;
      case 'victory':
        this.play('victory');
        break;
      case 'defeat':
        this.play('defeat');
        break;
    }
  }

  /** Footsteps, fires, wind and dripping water. Called every frame. */
  update(dt: number, ear: { x: number; y: number }, actors: Entity[], quiet: boolean, mood: Mood, steps: readonly Step[] = []): void {
    this.mood = mood;
    this.ear = ear;
    if (!quiet) {
      // A step is heard when the foot is seen to come down.
      for (const s of steps) this.footstep(s.e, s);
      for (const a of actors) {
        if (a.kind === 'enemy') this.meet(a.type);
        // The bonecaller, lifting his arms to the dead.
        const calls = a.kind === 'enemy' && a.type === 'bonecaller' && a.action === 'call';
        if (calls && !this.calling.has(a.id)) this.play('raiseDead', a, 2, 0.85);
        if (calls) this.calling.add(a.id);
        else this.calling.delete(a.id);
      }
      this.nextDrip -= dt;
      if (this.nextDrip <= 0) {
        this.nextDrip = 4 + Math.random() * 9;
        const at = { x: ear.x + Math.random() * 12 - 6, y: ear.y + Math.random() * 12 - 6 };
        if (!this.outdoors(ear) && this.outdoors(at) === false) this.play('drip', at);
      }
    }
    if (!this.loops.size) return;
    const open = (this.openAir = this.outdoors(ear));
    let fire: { x: number } | null = null;
    let near = 7;
    for (const l of this.dungeon.lights) {
      const d = l.kind === 'moon' ? 99 : dist(l.x, l.y, ear.x, ear.y);
      if (d < near) [near, fire] = [d, l];
    }
    const loud: Record<TrackName, number> = {
      explore: mood === 'none' ? 0.45 : mood === 'explore' ? 0.6 : mood === 'fight' ? 0.42 : 0,
      fight: mood === 'fight' ? 0.5 : 0,
      captain: mood === 'captain' ? 0.75 : 0,
    };
    for (const [name, gain] of this.music) {
      const rising = loud[name] > gain.gain.value;
      gain.gain.setTargetAtTime(loud[name] * (quiet && mood !== 'none' ? 0.4 : 1), this.ctx!.currentTime, rising ? 0.5 : 1.4);
    }
    this.blend('wind', quiet ? 0 : open ? 0.3 : 0.03);
    this.blend('deep', quiet ? 0 : open ? 0.05 : 0.3);
    this.blend('fire', quiet || !fire ? 0 : 0.34 * (1 - near / 7) ** 1.5, fire ? (fire.x - ear.x) / 8 : 0);
    this.wet.gain.setTargetAtTime(open ? 0.05 : 0.24, this.ctx!.currentTime, 0.4);
  }

  /** Opens what a foe is heard by, before it is needed. */
  private meet(type: EnemyTypeId): void {
    if (!this.ctx || this.met.has(type)) return;
    this.met.add(type);
    this.samples.open(setsOf([`hurt_${type}`, `die_${type}`, ...(isBossType(type) ? (['roar', 'entrance'] as const) : []), ...(type === 'mimic' ? (['mimicWake'] as const) : [])]));
  }

  /** Spikes rattle before they rise. Called every frame for the ones in view. */
  warn(id: number, on: boolean, where: { x: number; y: number }): void {
    if (on && !this.warned.has(id)) this.play('spikesWarn', where, 0.7);
    if (on) this.warned.add(id);
    else this.warned.delete(id);
  }

  private blend(name: LoopName, gain: number, side = 0): void {
    const l = this.loops.get(name);
    if (!l) return;
    const now = this.ctx!.currentTime;
    l.gain.gain.setTargetAtTime(gain, now, 0.35);
    l.pan.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, side)), now, 0.2);
  }

  private outdoors(p: { x: number; y: number }): boolean {
    // The road is always the first room. There is earth underfoot in some of the others too.
    return p.y > this.dungeon.rooms[0].y0 - 1.5 && [Tile.Earth, Tile.Forest].includes(tileAt(this.dungeon, Math.floor(p.x), Math.floor(p.y)));
  }

  private footstep(a: Entity, at: { x: number; y: number }): void {
    if (a.action === 'dead') return;
    const big = a.radius > 0.38;
    const t = tileAt(this.dungeon, Math.floor(at.x), Math.floor(at.y));
    if (a.kind === 'enemy') {
      if (t === Tile.Water) return this.play('stepWater', at, big ? 1.1 : 0.6, big ? 0.8 : 1);
      if (big) return this.play('stepHeavy', at, 0.9);
      if (a.type === 'skeleton') return this.play('stepBone', at, 0.8);
      return this.play(t === Tile.Planks ? 'stepWood' : t === Tile.Earth ? 'stepEarth' : 'stepStone', at, 0.6);
    }
    // Your own: the ground, and then what you are wearing.
    if (t === Tile.Water) this.play('stepWater', at, a.classId === 'knight' || a.classId === 'paladin' ? 1.05 : 0.8, a.classId === 'paladin' ? 0.9 : 1);
    else this.play(t === Tile.Planks ? 'stepWood' : t === Tile.Earth ? 'stepEarth' : 'stepStone', at, a.classId === 'knight' ? 1 : a.classId === 'paladin' ? 1.1 : 0.75, a.classId === 'paladin' ? 0.9 : a.classId === 'knight' ? 1 : 1.1);
    this.play(GEAR_SOUND[a.classId], at, 0.58);
  }
}

const GEAR_SOUND = { knight: 'gearKnight', paladin: 'gearPaladin', mage: 'gearMage', archer: 'gearArcher', warlock: 'gearMage' } as const;
