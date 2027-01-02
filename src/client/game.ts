/** Runs the game a Session describes: feeds it the local player's input, and hands what comes of it to the eye and the ear. */
import { deeperThan, playableRealm } from '../sim/dungeon/levels';
import { xpOf } from '../meta/characters';
import { carry, cleared, finish, settle } from '../meta/profile';
import type { OnlineSession } from '../net/online';
import { LocalSession, type Session } from '../net/session';
import { RISE_TIME } from '../sim/ai';
import { ENEMIES } from '../sim/data/enemies';
import { standing, type Standing } from '../sim/data/xp';
import { kitOf } from '../sim/items';
import { begun } from '../sim/things';
import type { ClassId, EnemyState, Gear, PlayerState, Sight, SimEvent } from '../sim/types';
import { type Mood, Sound } from './audio/sound';
import { Hud } from './hud/hud';
import { Controls } from './input/controls';
import { padInUse, standardPad } from './input/menuPad';
import type { Homecoming } from './menu/menu';
import { followDistance } from './camera/shoulder';
import { cameraDistanceControl, lookSensitivityControl } from './camera/cameraDistance';
import { kingIntroFor } from './camera/kingIntro';
import { BOLT_HEIGHT, bowReticle, crosshairSight, shouldUseShoulder, shotReticle, planarReticle } from './camera/shoulderInput';
import { MouseLook } from './camera/mouseLook';
import { change, depart, localKit, progress, startingGear, unlocked, who } from './progress';
import { saveSettings, settings } from './settings';
import type { CastId } from './world/cast';
import { dropsIn } from './world/figure';
import type { WorldView } from './world/view';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** Canvas pixels per CSS pixel: sharp on dense screens without drawing needless millions. */
const density = (): number => Math.max(1, Math.min(window.devicePixelRatio || 1, 2, 1440 / window.innerHeight, 2560 / window.innerWidth));
const FOES = [...Object.keys(ENEMIES), 'mimic'] as CastId[];

export class Game {
  session: Session;
  readonly controls: Controls;
  readonly audio: Sound;
  private readonly mouseLook?: MouseLook;
  private captureUnavailable = false;
  // Gameplay has no right-stick look. Do not seize the mouse once a pad is used on this page.
  private gamepad = false;
  /** False while the title screen is up. */
  started = false;
  /** What the last run came to, once it is over. */
  home: Homecoming | null = null;
  paused = false;
  /** A level is being put up: nothing moves and nothing new is drawn. */
  busy = true;
  /** Whom you have chosen to watch, once fallen. */
  private chosen: number | null = null;
  /** The line to the host is gone. */
  cut = false;
  /** A run has been set out on, and not yet come home from. */
  private out = false;
  /** What whoever is playing had learned before this run. */
  private knew = 0;
  /** The level this run set out from. */
  private first = 1;
  private readonly hud: Hud;
  /** Worlds from the host are put up one at a time. */
  private arriving: Promise<void> = Promise.resolve();
  private loud = 0.8;
  private last = 0;
  private slow = 0;
  private density = density();

  constructor(
    readonly view: WorldView,
    private readonly over: HTMLCanvasElement,
    /** Set when the game is being played on a host program. */
    readonly online?: OnlineSession,
  ) {
    this.session = online ?? new LocalSession(playableRealm(new URLSearchParams(location.search).get('realm')), settings.classId, startingGear(settings.classId), localKit());
    this.first = this.session.level;
    this.audio = new Sound(this.session.dungeon);
    this.view.onWarn = (id, on, where) => this.audio.warn(id, on, where);
    this.controls = new Controls(over, () => this.unit(), () => this.density);
    if (!this.controls.touch) {
      this.mouseLook = new MouseLook(over, () => this.controls.onMenuKey('pause'), () => {
        this.captureUnavailable = true;
        this.controls.swallow();
        this.syncMouseLook();
      }, () => this.controls.swallow()); // the click that takes the mouse is not also a blow
      window.addEventListener('blur', () => { if (this.mouseLook?.locked) this.controls.onMenuKey('pause'); });
    }
    this.fit();
    this.hud = new Hud(over, this);
    window.addEventListener('resize', () => this.fit());
    document.addEventListener('visibilitychange', () => this.audio.sleep(document.hidden));
  }

  /** Fetches everyone, puts the level up behind the title screen and starts the clock. */
  async start(): Promise<void> {
    await this.view.fetch(FOES);
    this.view.stage.setZoom(settings.fov);
    await this.enter();
    this.hud.open();
    if (this.online) {
      this.online.onWorld = (started, fresh, deeper) => {
        this.arriving = this.arriving.then(() => this.arrive(started, fresh, deeper));
      };
      this.online.onParty = () => this.hud.party();
      this.hud.party();
    }
    requestAnimationFrame(this.frame);
  }

  private async enter(): Promise<void> {
    this.busy = true;
    this.syncMouseLook();
    this.view.setShoulder(null);
    await Promise.all([this.view.enter(this.session.dungeon), this.view.fetchHeroes(this.session.state.players)]);
    this.audio.dungeon = this.session.dungeon;
    this.show();
    this.busy = false;
  }

  /** The host has put up a new world: a run is beginning, or has been called off. */
  private async arrive(started: boolean, fresh: boolean, deeper = false): Promise<void> {
    this.paused = false;
    if (fresh || deeper) this.mouseLook?.reset();
    await this.enter();
    this.home = null;
    if (started) {
      if (deeper) this.goOn();
      else if (fresh) this.setOut();
      this.hud.begin();
    } else {
      if (this.out) change(settle);
      this.out = false;
      this.started = false;
      this.hud.title();
    }
  }

  /** Down the stair as they were: the run and its purse go on, with nothing set out afresh. */
  private goOn(): void {
    this.started = true;
    this.out = true;
    this.controls.swallow();
  }

  /** Whether the level just won has another below it. */
  get deeper(): number | undefined {
    return this.session.state.phase === 'victory' ? deeperThan(this.session.level) : undefined;
  }

  /** The party's host, or a player on their own, leads the way down. */
  async descend(): Promise<void> {
    this.audio.unlock();
    if (this.online) {
      if (this.online.host && this.deeper) this.online.descend();
      return;
    }
    if (this.busy || !(this.session instanceof LocalSession) || !this.session.descend()) return;
    this.busy = true;
    this.home = null;
    this.paused = false;
    this.knew = xpOf(progress.characters, who());
    this.mouseLook?.reset();
    await this.enter();
    this.goOn();
    this.hud.begin();
  }

  private setOut(): void {
    this.audio.unlock();
    const brought = depart(settings.classId);
    this.online!.loadout({ classId: settings.classId, hero: who(), brought, unlocked: unlocked() });
    this.started = true;
    this.out = true;
    this.controls.swallow();
  }

  /** Into a run already under way: a guest who has not been in it, or anyone coming back to it. */
  stepIn(): void {
    if (this.online!.fresh) this.setOut();
    else {
      // What they set out with and earned before has been seen to; nothing is taken from them again.
      this.audio.unlock();
      this.started = true;
      this.controls.swallow();
    }
    this.online!.enter();
  }

  lost(): void {
    this.cut = true;
    this.paused = true;
    this.hud.lost();
  }

  private loadout() {
    return { classId: settings.classId, hero: who(), brought: startingGear(settings.classId), unlocked: unlocked() };
  }

  /** Draws everything afresh from the state as it now is. */
  show(): void {
    this.view.reset(this.session.state, this.me());
  }

  private fit(): void {
    this.density = density();
    this.over.width = Math.round(window.innerWidth * this.density);
    this.over.height = Math.round(window.innerHeight * this.density);
    this.view.stage.resize();
  }

  /** Size of one interface unit in canvas pixels. */
  unit(): number {
    const short = Math.min(window.innerWidth, window.innerHeight);
    return this.density * clamp(short / 720, 0.84, 1.3);
  }

  /** Where a spot of the world is on the display, in its canvas's pixels. */
  screenOf(x: number, h: number, y: number): { x: number; y: number } {
    const at = this.view.stage.project(x, h, y);
    return { x: at.x * this.density, y: at.y * this.density };
  }

  /** Whether the figure for a class is here to be shown. */
  async fetch(classId: ClassId): Promise<boolean> {
    try {
      await this.view.fetchHeroes([{ classId, worn: unlocked(classId).worn }]);
      return true;
    } catch {
      return false;
    }
  }

  /** Once you have fallen in a party: the companion the eye follows. */
  watchedPlayer(): PlayerState | undefined {
    if (!this.online || this.me().action !== 'dead') return undefined;
    const up = this.session.state.players.filter((p) => p.action !== 'dead');
    return up.find((p) => p.id === this.chosen) ?? up[0];
  }

  watch(id: number): void {
    this.chosen = id;
  }

  /** The next of those still standing, one way or the other. */
  watchNext(way: number): void {
    const up = this.session.state.players.filter((p) => p.action !== 'dead');
    const at = up.indexOf(this.watchedPlayer()!);
    if (up.length) this.chosen = up[(at + way + up.length) % up.length].id;
  }

  /** What this run has taught so far that is for this browser to keep. On a host, the host keeps it. */
  private learned(): number {
    return this.online ? 0 : this.session.state.xp;
  }

  /** The level of whoever is playing, as it is this moment. */
  standing(): Standing {
    return standing(this.online ? xpOf(progress.characters, who(this.me().classId)) + this.online.learning : this.knew + this.learned());
  }

  /** What the whole run taught, the level it began from and where that has come to. */
  private lesson(): { xp: number; from: number; now: Standing } {
    if (!this.online) return { xp: this.learned(), from: standing(this.knew).level, now: this.standing() };
    const { learned, learning } = this.online;
    const all = xpOf(progress.characters, who(this.me().classId)) + learning;
    return { xp: learned, from: standing(all - learned).level, now: standing(all) };
  }

  me(): PlayerState {
    return this.session.state.players.find((p) => p.playerId === this.session.localId)!;
  }

  /** Off, or back to where it was. */
  toggleSound(): boolean {
    if (settings.volume > 0) this.loud = settings.volume;
    this.setVolume(settings.volume > 0 ? 0 : this.loud);
    return settings.volume > 0;
  }
  setVolume(v: number): void {
    settings.volume = v;
    this.audio.setVolume(v);
    saveSettings();
  }
  setMusic(v: number): void {
    settings.music = v;
    this.audio.setMusic(v);
    saveSettings();
  }
  get shoulderCamera(): boolean {
    return !!this.mouseLook && shouldUseShoulder({ level: this.session.level, online: !!this.online, touch: this.controls.touch, gamepad: this.gamepad, captureUnavailable: this.captureUnavailable });
  }

  cameraControls(): HTMLElement | undefined {
    const orbit = this.shoulderCamera ? this.mouseLook : undefined;
    if (!orbit) return;
    const box = document.createElement('div');
    box.append(
      cameraDistanceControl('shoulder-camera-distance', orbit.distance, value => { orbit.distance = value; }),
      lookSensitivityControl('shoulder-look-sensitivity', orbit.sensitivity, value => { orbit.sensitivity = value; }),
    );
    return box;
  }

  /** Apply every HUD transition immediately, so its closing gesture can regain lock. */
  syncMouseLook(recapture = false): void {
    const active = this.shoulderCamera && this.started && !this.paused && !this.busy && !this.controls.menuOpen
      && this.session.state.phase === 'playing' && this.me().action !== 'dead' && !document.hidden;
    const intro = active && !!kingIntroFor(this.session.state, this.session.dungeon, this.me());
    this.mouseLook?.sync(active, intro);
    if (recapture) this.mouseLook?.capture();
  }

  /** How far back the overhead eye stands, 0..1. */
  setFov(v: number): void {
    settings.fov = v;
    this.view.stage.setZoom(v);
    saveSettings();
  }

  /** Change the title backdrop without replacing the page, settings, or profile. */
  async selectRealm(level: number): Promise<void> {
    if (this.online) return this.online.realm(level);
    if (this.busy || this.started || level === this.session.level || playableRealm(String(level)) !== level) return;
    this.session = new LocalSession(level, settings.classId, startingGear(settings.classId), localKit());
    this.first = level;
    this.mouseLook?.reset();
    await this.enter();
    const url = new URL(location.href);
    url.searchParams.set('realm', String(level));
    history.replaceState(history.state, '', url);
  }

  /** Back to an untouched dungeon behind the title screen. */
  async leave(): Promise<void> {
    if (this.online) {
      // The host calls the run off for everyone. A guest steps out alone, and may come back.
      if (this.online.host) this.online.stop();
      else location.reload();
      return;
    }
    if (this.out) change(settle); // whatever was in the purse comes home
    this.out = false;
    this.started = false;
    await this.begin(startingGear(settings.classId));
  }

  /** A new game at the chosen difficulty. */
  async restart(): Promise<void> {
    this.audio.unlock();
    if (this.online) {
      // The answer comes back as a new world.
      this.online.loadout(this.loadout());
      this.online.restart(settings.difficulty);
      return;
    }
    this.home = null;
    await this.begin(depart(settings.classId));
    this.started = true;
    this.out = true;
    this.controls.swallow();
  }

  /** In the camp, after a word with one of the traders: whoever is chosen now, with what they have now. */
  refit(): void {
    if (this.online) {
      if (!this.started) this.online.loadout(this.loadout());
      else if (!begun(this.session.state)) this.online.refit(settings.classId, depart(settings.classId), unlocked(), who());
      return;
    }
    if (begun(this.session.state)) return;
    this.session.refit(settings.classId, depart(settings.classId), localKit());
    this.knew = xpOf(progress.characters, who());
    this.show();
  }

  private async begin(gear: Gear): Promise<void> {
    // A run that has gone below starts again from the top.
    if (this.session.level !== this.first) this.session = new LocalSession(this.first, settings.classId, gear, localKit());
    this.paused = false;
    this.mouseLook?.reset();
    this.knew = xpOf(progress.characters, who());
    this.session.restart(settings.difficulty, settings.classId, gear, localKit());
    await this.enter();
  }

  /** The boss, while he is up and fighting, or all of them if there are two: how much is left of them, out of how much. */
  boss(): { name: string; hp: number; maxHp: number; enraged: boolean } | null {
    const { enemies } = this.session.state;
    const up = enemies.find((e) => ENEMIES[e.type].boss && e.targetId !== null && e.action !== 'dead');
    if (!up) return null;
    const all = enemies.filter((e) => e.type === up.type && e.roomId === up.roomId);
    const sum = (of: (e: EnemyState) => number) => all.reduce((n, e) => n + of(e), 0);
    const { name } = ENEMIES[up.type];
    // Where there are two of them, the name already says so.
    return { name, hp: sum((e) => Math.max(0, e.hp)), maxHp: sum((e) => e.maxHp), enraged: all.some((e) => e.enraged && e.action !== 'dead') };
  }

  private mood(): Mood {
    if (!this.started) return 'none';
    if (this.boss()) return 'captain';
    const me = this.me();
    const hunted = this.session.state.enemies.some((e) => e.action !== 'dead' && e.targetId !== null && Math.hypot(e.x - me.x, e.y - me.y) < 13);
    return hunted ? 'fight' : 'explore';
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const passed = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    // The real time since the last frame, but never a great leap after a stall.
    const dt = Math.min(passed, 0.1);
    if (this.busy) return;
    this.step(dt);
    // A machine that cannot keep up is asked for less.
    this.slow = passed > 0.028 && passed < 0.25 ? this.slow + passed : Math.max(0, this.slow - passed * 2);
    if (this.slow > 3) {
      this.view.stage.ease();
      this.slow = 0;
    }
  };

  /** One frame of the game. */
  step(dt: number): void {
    const { session, view, controls } = this;
    let me = this.me();
    const playing = this.started && !this.paused;
    if (this.mouseLook && !this.gamepad && padInUse(standardPad())) this.gamepad = true;
    const orbit = this.shoulderCamera ? this.mouseLook : undefined;
    const intro = orbit && kingIntroFor(session.state, session.dungeon, me);
    let reticleAim: number | null = null;
    let bowSight: Sight | undefined;
    let cameraPrepared = false;
    this.syncMouseLook();
    view.setShoulder(orbit && this.started ? { ...orbit.view, distance: followDistance(orbit.distance), map: session.map } : null);
    if (this.online && !playing) {
      // The others do not wait for your menu.
      const { events, consumed } = session.update(dt, controls.idle());
      if (consumed) controls.consumed();
      for (const ev of events) this.react(ev);
    } else if (playing) {
      const at = session.positionOf(me);
      const { attack, weapon } = kitOf(me);
      const reach = attack.ranged ? Math.min(8, attack.reach) : 0;
      const under = (px: number, py: number) => view.stage.under(px / this.density, py / this.density, 1) ?? at;
      const finished = session.state.phase !== 'playing' || me.action === 'dead';
      const canControl = !controls.menuOpen && !finished && (!orbit || (!intro && orbit.locked && !document.hidden));
      let heading: { yaw: number; aim: number } | undefined;
      if (orbit && canControl) {
        view.prepareShoulder(at, dt);
        cameraPrepared = true;
        const { yaw, pitch } = orbit.view;
        const eye = view.stage.camera.position;
        if (weapon === 'bow') {
          const foes = session.state.enemies.map((foe) => ({ foe, ...session.positionOf(foe) }));
          const shot = bowReticle(at, yaw, crosshairSight(eye, yaw, pitch, at, foes, (ax, ay, bx, by) => session.map.clearShot(ax, ay, bx, by), attack.reach));
          heading = { yaw, aim: shot.aim };
          bowSight = shot.sight;
        } else heading = { yaw, aim: attack.ranged ? planarReticle(me, yaw, eye).aim : yaw - Math.PI / 2 };
      }
      const input = canControl ? controls.read(at.x, at.y, under, session.state.enemies, reach, (e) => session.map.clearShot(me.x, me.y, e.x, e.y), heading) : controls.idle();
      if (heading && attack.ranged && me.action !== 'dead') reticleAim = input.aim;
      // Only solo waits for capture. A host needs neutral input now rather than replaying our last held movement.
      const elapsed = this.online || canControl || intro || finished || input.choose !== -1 ? dt : 0;
      const { events, consumed } = session.update(elapsed, bowSight ? { ...input, sight: bowSight } : input);
      if (consumed) controls.consumed();
      for (const ev of events) this.react(ev);
    } else {
      controls.consumed();
    }
    me = this.me();
    // The fallen watch over whoever they choose of those still on their feet.
    const watched = this.watchedPlayer();
    controls.watching = !!watched;
    const at = session.positionOf(watched ?? me);
    const lead = { x: 0, y: 0 };
    if (!orbit && !controls.touch && playing && !watched) {
      // Lean a little towards where you are looking.
      const { metre } = view.stage;
      lead.x = clamp((controls.pointer.x / this.density - window.innerWidth / 2) / metre, -9, 9) * 0.14;
      lead.y = clamp((controls.pointer.y / this.density - window.innerHeight / 2) / metre, -7, 7) * 0.14;
    }
    const passed = this.paused && !this.online ? 0 : dt;
    view.update(
      {
        state: session.state,
        me,
        at: (e) => session.positionOf(e),
        boltAt: (b) => session.positionOfBolt(b),
        late: session.late,
        lead,
        watched,
      },
      passed,
      cameraPrepared ? 0 : passed,
    );
    this.audio.update(dt, at, [...session.state.players, ...session.state.enemies, ...session.state.servants], !this.started || (this.paused && !this.online), this.mood(), this.view.steps);
    view.render();
    this.hud.update();
    this.syncMouseLook();
    if (orbit) {
      const { stage } = view;
      const show = !view.kingEntrance && !watched && me.action !== 'dead';
      const mark = shotReticle(at, show ? reticleAim : null);
      const reticle = show && bowSight ? { x: stage.width / 2, y: stage.height / 2, z: 0 } : mark && stage.project(mark.x, BOLT_HEIGHT, mark.y);
      orbit.drawReticle(reticle, stage.width, stage.height);
    }
  }

  private react(ev: SimEvent): void {
    const { state } = this.session;
    const me = this.me();
    this.view.react(ev, state, me);
    this.audio.handle(ev, state, me.id);
    if (ev.type === 'rise') {
      const who = state.enemies.find((e) => e.id === ev.actorId);
      if (who && dropsIn(who, this.view.fixtures.inWater(ev))) setTimeout(() => this.audio.play('stepHeavy', ev, 1.6), RISE_TIME * 980);
    }
    // Noted at every room, so that a page that closes loses very little.
    if (ev.type === 'coins' || ev.type === 'bought' || ev.type === 'roomEntered' || ev.type === 'roomCleared' || ev.type === 'solved' || ev.type === 'xp') change((p) => carry(p, me.coins, this.learned()));
    else if (ev.type === 'victory' && this.out && deeperThan(this.session.level)) {
      // Still out: the purse is brought home when the run ends.
      const learned = this.lesson();
      const triumph = change((p) => cleared(p, me.coins, this.learned()));
      this.home = { purse: me.coins, triumph, learned };
    } else if ((ev.type === 'victory' || ev.type === 'defeat') && this.out) {
      this.out = false;
      const learned = this.lesson();
      const came = change((p) => finish(p, me.coins, ev.type === 'victory', this.learned()));
      this.home = { ...came, learned };
    }
    this.hud.onSim(ev);
  }
}