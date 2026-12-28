/**
 * Keyboard and mouse, with a basic touch pad for phones, turned into the one
 * PlayerInput the simulation understands. What each key does comes from the
 * player's bindings.
 */
import { hidden } from '../../sim/combat';
import { dist } from '../../sim/math';
import type { EnemyState, Order, PlayerInput } from '../../sim/types';
import { settings } from '../settings';
import { actionFor, type ActionId } from './bindings';

export interface Button {
  x: number;
  y: number;
  r: number;
}

export type TouchName = 'attack' | 'block' | 'dodge' | 'drink' | 'ability' | 'use';
/** Fingers rather than a mouse. Some tablets call themselves computers, so ask about the pointer. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

const PRESSES: TouchName[] = ['attack', 'block', 'dodge', 'drink', 'ability', 'use'];

/** The bag has a button too, but it is no part of fighting. */
export function touchButtons(width: number, height: number, unit: number): Record<TouchName | 'bag', Button> {
  return {
    attack: { x: width - 78 * unit, y: height - 96 * unit, r: 50 * unit },
    block: { x: width - 182 * unit, y: height - 62 * unit, r: 40 * unit },
    dodge: { x: width - 178 * unit, y: height - 160 * unit, r: 34 * unit },
    drink: { x: width - 80 * unit, y: height - 196 * unit, r: 30 * unit },
    // Only there while something is in reach: with the others where there is room, so as not to hide what you are looking at, and otherwise above them.
    use: width > 640 * unit ? { x: width - 232 * unit, y: height - 216 * unit, r: 36 * unit } : { x: Math.min(width / 2, width - 238 * unit), y: height - 246 * unit, r: 36 * unit },
    // Only there for those who have learned one.
    ability: { x: width - 151 * unit, y: height - 237 * unit, r: 33 * unit },
    bag: { x: width - 82 * unit, y: height - 265 * unit, r: 27 * unit },
  };
}

export class Controls {
  /** Whether to show the pad: where fingers are the usual way to point, and anywhere else once one has been used. */
  touch = isTouchDevice();
  /** Thumb stick: where it started and where the thumb is now, in screen pixels. */
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  /** Which finger is on which button. */
  readonly fingers: Record<TouchName, number | null> = { attack: null, block: null, dodge: null, drink: null, ability: null, use: null };
  /** Called for actions that are not part of fighting: the bag, pause and mute. */
  onMenuKey: (action: ActionId) => void = () => {};
  /** While a menu is up, keys belong to it. */
  menuOpen = true;
  /** Which boon has been picked from a chest, until the simulation has heard. */
  choice = -1;
  /** What has been asked for in the inventory, oldest first, until the simulation has heard. */
  readonly orders: Order[] = [];
  /** Where the corner of the map is on the screen. A tap on it opens the whole of it. */
  mapArea: { x: number; y: number; w: number; h: number } | null = null;
  /** Whether there is something here to open, and so a button to press. */
  canUse = false;
  /** Whether they have an ability to use, likewise. */
  canAct = false;
  /** Fallen and looking on: left and right go from one companion to the next. */
  watching = false;
  onWatch: (way: number) => void = () => {};
  /** Given each click and tap first, in case it is for something drawn over the world. */
  onTap: (x: number, y: number) => boolean = () => false;
  /** Pressed since the simulation last looked, however briefly. */
  private readonly latch: Record<TouchName, boolean> = { attack: false, block: false, dodge: false, drink: false, ability: false, use: false };
  /** Keys and mouse buttons that are down now. */
  private readonly down = new Set<string>();
  private mouseAim = false;
  private lastAim = -Math.PI / 2;
  private swallowing = false;
  /** Where the mouse is, in the canvas's own pixels. */
  readonly pointer = { x: 0, y: 0 };

  /** canvas: what is clicked and touched. density: its pixels to one of the page's. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly unit: () => number,
    private readonly density: () => number,
  ) {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (this.menuOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') return this.onMenuKey('pause');
      const action = actionFor(settings.bindings, e.code);
      if (!action) return;
      e.preventDefault(); // no scrolling on Space or the arrows
      if (!e.repeat) this.press(e.code, action);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    canvas.addEventListener('mousedown', (e) => {
      window.focus();
      this.mouseAim = true;
      this.look(e);
      if (this.menuOpen) return;
      if (e.button === 0 && this.onTap(...this.spot(e))) return;
      const code = `Mouse${e.button}`;
      const action = actionFor(settings.bindings, code);
      if (!action) return;
      e.preventDefault(); // no scrolling on the middle button, no going back on the side ones
      this.press(code, action);
    });
    window.addEventListener('mouseup', (e) => {
      if (actionFor(settings.bindings, `Mouse${e.button}`) && !this.menuOpen) e.preventDefault();
      this.down.delete(`Mouse${e.button}`);
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      // Or a tap would be heard a second time, as a click of the mouse.
      e.preventDefault();
      if (!this.menuOpen) this.touchDown(e.pointerId, ...this.spot(e));
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.mouseAim = true;
        this.look(e);
      } else if (this.stick?.id === e.pointerId) [this.stick.x, this.stick.y] = this.spot(e);
    });
    const release = (e: PointerEvent) => {
      if (this.stick?.id === e.pointerId) this.stick = null;
      for (const name of PRESSES) if (this.fingers[name] === e.pointerId) this.fingers[name] = null;
    };
    // A phone browser may make a gesture of a tap (a magnifying glass, a double tap) and keep the next touches
    // for itself. And should it ever fail to say a finger has lifted, no finger down means nothing is held.
    const claim = (e: TouchEvent) => e.cancelable && e.preventDefault();
    for (const type of ['touchstart', 'touchmove', 'touchend'] as const) canvas.addEventListener(type, claim, { passive: false });
    const lifted = (e: TouchEvent) => {
      if (e.touches.length) return;
      this.stick = null;
      for (const name of PRESSES) this.fingers[name] = null;
    };
    window.addEventListener('touchend', lifted);
    window.addEventListener('touchcancel', lifted);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', () => this.release());
  }

  private spot(e: MouseEvent): [number, number] {
    const d = this.density();
    return [e.clientX * d, e.clientY * d];
  }
  private look(e: MouseEvent): void {
    [this.pointer.x, this.pointer.y] = this.spot(e);
  }

  private press(code: string, action: ActionId): void {
    if (action === 'bag' || action === 'map' || action === 'pause' || action === 'mute') return this.onMenuKey(action);
    if (this.watching && (action === 'left' || action === 'right')) return this.onWatch(action === 'left' ? -1 : 1);
    this.down.add(code);
    if ((PRESSES as string[]).includes(action)) this.latch[action as TouchName] = true;
  }

  private touchDown(id: number, x: number, y: number): void {
    this.touch = true;
    this.mouseAim = false;
    if (this.onTap(x, y)) return;
    const { width, height } = this.canvas;
    const map = this.mapArea;
    if (map && x > map.x && x < map.x + map.w && y > map.y && y < map.y + map.h) return this.onMenuKey('map');
    const buttons = touchButtons(width, height, this.unit());
    // The button whose middle is nearest, if the finger is on or just beside it.
    const hit = ([...PRESSES, 'bag'] as const).filter((name) => (name !== 'use' || this.canUse) && (name !== 'ability' || this.canAct)).map((name) => ({ name, off: dist(x, y, buttons[name].x, buttons[name].y) / buttons[name].r })).sort((a, b) => a.off - b.off)[0];
    if (hit.off < 1.25) {
      if (hit.name === 'bag') return this.onMenuKey('bag');
      this.fingers[hit.name] = id;
      this.latch[hit.name] = true;
    } else if (x < width * 0.6) {
      this.stick = { id, ox: x, oy: y, x, y };
    }
  }

  /** What is sent while a menu is up in a game that does not stop for it: only what was chosen there. */
  idle(): PlayerInput {
    return { moveX: 0, moveY: 0, aim: this.lastAim, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: this.choice, order: this.orders[0] ?? null };
  }

  /** Let go of everything, as when the window loses focus or a menu opens. */
  release(): void {
    this.stick = null;
    for (const name of PRESSES) this.fingers[name] = null;
    this.down.clear();
    this.orders.length = 0;
    this.consumed();
  }

  /**
   * Ignore every button until they have all been let go, so
   * that the click that starts or resumes the game is not also a sword stroke.
   */
  swallow(): void {
    this.swallowing = true;
    this.forget();
  }

  private held(action: ActionId): boolean {
    return settings.bindings[action].some((code) => code !== null && this.down.has(code));
  }

  /** x, y: where the player is, in metres. under: the spot of the world under the mouse, at the height of a chest. reach: how far this class shoots, or 0. */
  read(x: number, y: number, under: (px: number, py: number) => { x: number; y: number }, enemies: EnemyState[], reach = 0, sees: (e: EnemyState) => boolean = () => true): PlayerInput {
    let moveX = Number(this.held('right')) - Number(this.held('left'));
    let moveY = Number(this.held('down')) - Number(this.held('up'));

    if (this.stick) {
      const dx = this.stick.x - this.stick.ox;
      const dy = this.stick.y - this.stick.oy;
      const length = Math.hypot(dx, dy);
      const full = 46 * this.unit();
      if (length > full * 0.18) {
        const push = Math.min(1, length / full);
        moveX = (dx / length) * push;
        moveY = (dy / length) * push;
      }
    }

    if (this.mouseAim) {
      const at = under(this.pointer.x, this.pointer.y);
      this.lastAim = Math.atan2(at.y - y, at.x - x);
    } else {
      // No mouse: turn to the nearest foe in reach, else face the way you walk.
      let best: EnemyState | null = null;
      let bestD = Math.max(this.touch ? 3.2 : 2.4, reach);
      for (const e of enemies) {
        const d = dist(x, y, e.x, e.y);
        if (e.action !== 'dead' && !hidden(e) && d < bestD && (d < 2.4 || sees(e))) {
          best = e;
          bestD = d;
        }
      }
      if (best) this.lastAim = Math.atan2(best.y - y, best.x - x);
      else if (moveX || moveY) this.lastAim = Math.atan2(moveY, moveX);
    }

    const now = Object.fromEntries(PRESSES.map((name) => [name, this.fingers[name] !== null || this.held(name)])) as Record<TouchName, boolean>;
    if (this.swallowing) {
      this.forget();
      this.swallowing = PRESSES.some((name) => now[name]);
      return { moveX, moveY, aim: this.lastAim, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: this.choice, order: this.orders[0] ?? null };
    }
    for (const name of PRESSES) now[name] ||= this.latch[name];
    return { moveX, moveY, aim: this.lastAim, ...now, choose: this.choice, order: this.orders[0] ?? null };
  }

  /** The simulation has seen the last input: forget one-off clicks. */
  consumed(): void {
    this.choice = -1;
    this.orders.shift();
    this.forget();
  }

  private forget(): void {
    for (const name of PRESSES) this.latch[name] = false;
  }
}
