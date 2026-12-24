/** Plays the synthesised sounds: placed left or right of you, quieter with distance, echoing indoors. */
import { Tile, tileAt, type Dungeon } from '../../sim/dungeon/types';
import { dist } from '../../sim/math';
import type { Entity, SimEvent, WorldState } from '../../sim/types';
import { settings } from '../settings';
import { echo, LOOPS, RATE, SOUNDS, type LoopName, type SoundName } from './synth';

const HEARING = 13; // metres
const MAX_VOICES = 26;

function resample(a: Float32Array, ratio: number): Float32Array {
  const out = new Float32Array(Math.floor((a.length - 1) * ratio));
  for (let i = 0; i < out.length; i++) {
    const at = i / ratio;
    const k = Math.floor(at);
    out[i] = a[k] + ((a[k + 1] ?? 0) - a[k]) * (at - k);
  }
  return out;
}

interface Ambience {
  gain: GainNode;
  pan: StereoPannerNode;
}

export class Sound {
  /** How often each sound has been played. Handy for tests. */
  readonly played: Partial<Record<SoundName, number>> = {};
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private dry!: GainNode;
  private wet!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly loops = new Map<LoopName, Ambience>();
  private readonly lastAt = new Map<string, number>();
  private readonly steps = new Map<number, number>();
  private voices = 0;
  private ear = { x: 0, y: 0 };
  private nextDrip = 6;

  constructor(private readonly dungeon: Dungeon) {}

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
    this.setVolume(settings.volume);
    void ctx.resume();
    // Prepared a few at a time so the first frame does not stall.
    const names = Object.keys(SOUNDS) as SoundName[];
    const prepare = () => {
      const until = performance.now() + 6;
      while (names.length && performance.now() < until) this.load(names.shift()!);
      if (names.length) setTimeout(prepare, 8);
      else this.startLoops();
    };
    prepare();
  }

  setVolume(v: number): void {
    if (this.ctx) this.master.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03);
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

  private load(name: SoundName): AudioBuffer[] {
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = SOUNDS[name].map((make) => this.toBuffer(make()))));
    return list;
  }

  private startLoops(): void {
    const ctx = this.ctx!;
    const names = Object.keys(LOOPS) as LoopName[];
    const next = () => {
      const name = names.shift();
      if (!name) return;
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

    const list = this.load(name);
    const src = ctx.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = pitch * (where ? 0.94 + Math.random() * 0.12 : 1);
    const g = ctx.createGain();
    g.gain.value = loud;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side;
    src.connect(g).connect(pan);
    pan.connect(this.dry);
    pan.connect(this.wet);
    this.voices++;
    src.onended = () => {
      this.voices--;
      pan.disconnect();
    };
    src.start();
  }

  handle(ev: SimEvent, state: WorldState): void {
    const find = (id: number): Entity | undefined => state.players.find((p) => p.id === id) ?? state.enemies.find((e) => e.id === id);
    const kind = (e?: Entity) => (e?.kind === 'enemy' ? (e.type === 'skeleton' ? 'bones' : e.type === 'bandit' || e.type === 'crossbow' ? 'man' : 'armour') : 'man');

    switch (ev.type) {
      case 'swing':
        this.play(ev.weapon === 'crossbow' ? 'aim' : ev.weapon === 'heavy' ? 'swingBig' : ev.weapon === 'greatsword' ? 'swingHeavy' : ev.weapon === 'axe' ? 'swingAxe' : 'swing', find(ev.actorId), 0.8);
        break;
      case 'hit': {
        const target = find(ev.targetId);
        this.play(kind(target) === 'bones' ? 'hitBone' : ev.armored || kind(target) === 'armour' ? 'hitArmour' : 'hitFlesh', ev);
        if (target?.kind === 'player' && target.hp > 0) this.play('hurt', ev, 0.8);
        break;
      }
      case 'block':
        this.play(ev.broken ? 'guardBreak' : 'block', ev);
        break;
      case 'roll':
        this.play('roll', ev);
        break;
      case 'slam':
      case 'crash':
        this.play(ev.type, ev);
        break;
      case 'enraged':
        this.play('roar', ev);
        break;
      case 'shot':
      case 'boltStopped':
        this.play(ev.type, ev);
        break;
      case 'charged':
        this.play('charged', find(ev.actorId));
        break;
      case 'drink':
        this.play('drink', find(ev.actorId));
        break;
      case 'heal':
        this.play('heal', find(ev.actorId));
        break;
      case 'parry':
        this.play('parry', ev, 1, ev.heavy ? 0.84 : 1);
        break;
      case 'death':
        if (find(ev.actorId)?.kind === 'enemy' && (find(ev.actorId) as { type: string }).type === 'warlord') this.play('roar', ev, 0.8, 0.72);
        this.play({ bones: 'dieBones', man: 'dieMan', armour: 'dieArmour' }[kind(find(ev.actorId))] as SoundName, ev);
        break;
      case 'alert':
        if ((find(ev.actorId) as { type?: string } | undefined)?.type === 'warlord') {
          this.play('roar', undefined, 0.8);
          break;
        }
        this.play({ bones: 'alertBones', man: 'alertMan', armour: 'alertArmour' }[kind(find(ev.actorId))] as SoundName, find(ev.actorId), 0.9);
        break;
      case 'roomEntered':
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
  update(dt: number, ear: { x: number; y: number }, actors: Entity[], quiet: boolean, boss: boolean): void {
    this.ear = ear;
    if (!quiet) {
      for (const a of actors) this.footstep(a);
      this.nextDrip -= dt;
      if (this.nextDrip <= 0) {
        this.nextDrip = 4 + Math.random() * 9;
        const at = { x: ear.x + Math.random() * 12 - 6, y: ear.y + Math.random() * 12 - 6 };
        if (!this.outdoors(ear) && this.outdoors(at) === false) this.play('drip', at);
      }
    }
    if (!this.loops.size) return;
    const open = this.outdoors(ear);
    let fire: { x: number } | null = null;
    let near = 7;
    for (const l of this.dungeon.lights) {
      const d = l.kind === 'moon' ? 99 : dist(l.x, l.y, ear.x, ear.y);
      if (d < near) [near, fire] = [d, l];
    }
    this.blend('drums', boss && !quiet ? 0.5 : 0);
    this.blend('wind', quiet ? 0 : open ? 0.3 : 0.03);
    this.blend('deep', quiet ? 0 : open ? 0.05 : 0.3);
    this.blend('fire', quiet || !fire ? 0 : 0.34 * (1 - near / 7) ** 1.5, fire ? (fire.x - ear.x) / 8 : 0);
    this.wet.gain.setTargetAtTime(open ? 0.05 : 0.24, this.ctx!.currentTime, 0.4);
  }

  private blend(name: LoopName, gain: number, side = 0): void {
    const l = this.loops.get(name);
    if (!l) return;
    const now = this.ctx!.currentTime;
    l.gain.gain.setTargetAtTime(gain, now, 0.35);
    l.pan.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, side)), now, 0.2);
  }

  private outdoors(p: { x: number; y: number }): boolean {
    const t = tileAt(this.dungeon, Math.floor(p.x), Math.floor(p.y));
    return p.y > 48.5 && (t === Tile.Earth || t === Tile.Forest);
  }

  private footstep(a: Entity): void {
    if (a.action === 'dead') return;
    const big = a.radius > 0.38;
    const n = Math.floor(a.walked / (big ? 0.62 : 0.74));
    const last = this.steps.get(a.id);
    this.steps.set(a.id, n);
    if (last === undefined || n === last || !a.moving) return;
    if (big) return this.play('stepHeavy', a, 0.9);
    if (a.kind === 'enemy' && a.type === 'skeleton') return this.play('stepBone', a);
    const t = tileAt(this.dungeon, Math.floor(a.x), Math.floor(a.y));
    this.play(t === Tile.Planks ? 'stepWood' : t === Tile.Earth ? 'stepEarth' : 'stepStone', a, a.kind === 'player' ? 1 : 0.7);
  }
}
