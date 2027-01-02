import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { kingIntroFor } from '../src/client/camera/kingIntro';
import { MouseLook } from '../src/client/camera/mouseLook';
import { Game } from '../src/client/game';
import { Controls } from '../src/client/input/controls';
import { Stage } from '../src/client/world/stage';
import { WorldView, type Moment } from '../src/client/world/view';
import type { PlayerInput } from '../src/sim/types';
import { arena } from './arena';

it('keeps the rendered shoulder heading through the yaw seam, recapture and a boss entrance', () => {
  class Node extends EventTarget {
    hidden = false;
    append() {}
    setAttribute() {}
  }
  const notify = (target: EventTarget, type: string, props = {}) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  const win = Object.assign(new EventTarget(), { focus() {}, matchMedia: () => ({ matches: false }) });
  const doc = Object.assign(new EventTarget(), {
    hidden: false, createElement: () => new Node(), createTextNode: () => new Node(), pointerLockElement: null as EventTarget | null,
    exitPointerLock() { doc.pointerLockElement = null; notify(doc, 'pointerlockchange'); },
  });
  const canvas = Object.assign(new Node(), {
    parentElement: new Node(),
    requestPointerLock() { doc.pointerLockElement = canvas; notify(doc, 'pointerlockchange'); },
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', { getItem: () => null });
  try {
    const surface = canvas as unknown as HTMLCanvasElement;
    const controls = new Controls(surface, () => 1, () => 1);
    controls.menuOpen = false;
    const mouseLook = new MouseLook(surface, () => {}, () => {}, () => controls.swallow());
    const stage = Object.assign(Object.create(Stage.prototype) as Stage, { camera: new PerspectiveCamera(57, 16 / 9), scene: new Scene() });
    const { d, sim, me } = arena({ role: 'lair', at: { x: 18.5, y: 21.9 }, foes: [['minerboss', 18.5, 10]] });
    const view: WorldView = Object.assign(Object.create(WorldView.prototype), {
      dungeon: d, stage, render() {},
      // Run the same camera setup as WorldView.update, without drawing assets.
      update(this: WorldView, m: Moment, dt: number, cameraDt = dt) {
        const boss = kingIntroFor(m.state, d, m.me);
        this.prepareShoulder(m.at(m.me), cameraDt, boss && { king: boss, at: m.at(boss) });
      },
    });
    const game: Game = Object.assign(Object.create(Game.prototype), {
      session: {
        dungeon: d, map: sim.map, state: sim.state, localId: me.playerId, level: 2,
        positionOf: (e: { x: number; y: number }) => e,
        update: (seconds: number, input: PlayerInput) => ({
          events: seconds ? sim.step({ [me.playerId]: input }) : [], consumed: seconds > 0,
        }),
      }, view, controls, mouseLook, started: true, audio: { update() {} }, hud: { update() {} }, react() {},
    });
    controls.onMenuKey = () => { game.paused = !game.paused; game.syncMouseLook(); };
    const direction = () => stage.camera.getWorldDirection(new Vector3());
    const move = (movementX: number, movementY = 0) => notify(doc, 'mousemove', { movementX, movementY });
    const click = () => {
      notify(canvas, 'mousedown', { button: 0, clientX: 20, clientY: 20 });
      notify(win, 'mouseup', { button: 0 });
    };
    const escape = () => notify(win, 'keydown', { code: 'Escape' });
    const frame = () => game.step(1 / 60);
    game.syncMouseLook();
    click();
    expect(mouseLook.locked).toBe(true);
    for (let i = 0; i < 12; i++) move(100);
    frame();
    const beforeSeam = direction();
    expect(beforeSeam.x).toBeGreaterThan(0);
    move(20);
    frame();
    expect(direction().x).toBeLessThan(0);
    expect(beforeSeam.dot(direction())).toBeGreaterThan(0.998);

    const beforePause = direction();
    escape();
    expect(mouseLook.locked).toBe(false);
    move(200, 50);
    escape();
    click();
    frame();
    expect(mouseLook.locked).toBe(true);
    expect(beforePause.dot(direction())).toBeCloseTo(1, 10);

    for (let i = 0; i < 12; i++) move(-100);
    move(-20, 26);
    frame();
    const gameplayHeading = direction();
    const startY = me.y;
    notify(win, 'keydown', { code: 'KeyW' });
    for (let i = 0; i < 50 && !view.kingEntrance; i++) frame();
    expect(me.y).toBeLessThan(startY);
    expect(view.kingEntrance).toBe(true);
    expect(mouseLook.locked).toBe(true);
    const cinematicHeading = direction();
    expect(cinematicHeading.dot(gameplayHeading)).toBeLessThan(0.99);
    move(100, 100);
    frame();
    notify(win, 'keyup', { code: 'KeyW' });
    expect(cinematicHeading.dot(direction())).toBeCloseTo(1, 10);
    for (let i = 0; i < 300 && view.kingEntrance; i++) frame();
    expect(view.kingEntrance).toBe(false);
    expect(mouseLook.locked).toBe(true);
    expect(gameplayHeading.dot(direction())).toBeCloseTo(1, 10);
  } finally {
    vi.unstubAllGlobals();
  }
});
