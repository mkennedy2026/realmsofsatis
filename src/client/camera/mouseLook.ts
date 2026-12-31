import { desktop } from '../desktop';
import { el } from '../menu/el';
import { savedCameraDistance, savedLookSensitivity } from './cameraDistance';
import { START_LOOK, turnShoulderLook } from './shoulderInput';
import './mouseLook.css';

const RELOCK_WAIT = 1500;

/** Owns the pointer only while the shoulder camera is in live play. */
export class MouseLook {
  view = { ...START_LOOK };
  distance = savedCameraDistance();
  sensitivity = savedLookSensitivity();
  private active = false;
  private cinematic = false;
  private hadLock = false;
  private releasing = false;
  private pending?: { explicit: boolean };
  private lostAt = -Infinity;
  private retry?: ReturnType<typeof setTimeout>;
  private retried = false;
  private readonly gate = el('aside', { class: 'mouse-look-prompt', hidden: '' });
  private readonly error = el('p', { role: 'alert' });
  private readonly dot = el('div', { class: 'shoulder-reticle', hidden: '', 'aria-hidden': 'true' });

  constructor(private readonly canvas: HTMLCanvasElement, onLost: () => void, private readonly onFallback: () => void, onClick: () => void = () => {}) {
    this.gate.append(el('strong', {}, 'Click to look around'), this.error);
    canvas.parentElement!.append(this.gate, this.dot);
    if (desktop()) {
      // TEMPORARY: recorded by the app while the Esc delay is being run down.
      document.addEventListener('pointerlockchange', () => console.log(`[mouse] lock ${this.locked}`));
      document.addEventListener('pointerlockerror', () => console.log('[mouse] lock refused'));
      window.addEventListener('keydown', (e) => { if (e.code === 'Escape') console.log(`[mouse] key Esc trusted ${e.isTrusted}`); }, true);
      // The app's own retry is quick: no click message unless that fails too.
      this.gate.classList.add('patient');
      document.addEventListener('satis-capture', () => this.request(false));
      // Should Esc both free the mouse and reach the page, it must pause once, not pause and resume.
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' && performance.now() - this.lostAt < 200) e.stopImmediatePropagation();
      }, true);
    }
    // Browsers hand over the mouse only on a click or key press: any click on the game will do.
    canvas.addEventListener('mousedown', () => {
      if (!this.active || this.cinematic || this.locked) return;
      onClick();
      this.capture(true);
    });
    document.addEventListener('pointerlockerror', () => this.failed(this.pending));
    document.addEventListener('pointerlockchange', () => {
      const lost = this.hadLock && !this.locked && !this.releasing;
      this.pending = undefined;
      this.releasing = false;
      if (this.hadLock && !this.locked) this.lostAt = performance.now();
      this.hadLock = this.locked;
      desktop()?.mouseHeld(this.locked);
      if (this.locked) this.retried = false;
      if (this.locked && !this.active) this.release();
      if (lost && this.active) onLost();
      this.show();
    });
    document.addEventListener('mousemove', (e) => {
      if (this.active && this.locked && !this.cinematic) this.view = turnShoulderLook(this.view, e.movementX, e.movementY, this.sensitivity);
    });
  }

  get locked(): boolean { return document.pointerLockElement === this.canvas; }

  /** Call synchronously from a click or key gesture, not from the next animation frame. */
  capture(explicit = false): void {
    // The app asks through its main process, which can make it count as a click.
    const app = desktop();
    if (app && !explicit) {
      if (this.active && !this.cinematic && !this.locked) app.giveMouse();
      return;
    }
    this.request(explicit);
  }

  private request(explicit: boolean): void {
    if (!this.active || this.cinematic || this.locked || this.releasing || (this.pending && !explicit)) return;
    const attempt = this.pending = { explicit };
    this.error.textContent = '';
    try { void this.canvas.requestPointerLock()?.catch(() => this.failed(attempt)); }
    catch { this.failed(attempt); }
  }

  private failed(attempt: typeof this.pending): void {
    if (!attempt || this.pending !== attempt) return;
    this.pending = undefined;
    if (!this.active || this.locked) return;
    // Chromium refuses for a second or so after an Esc it handled itself: the app tries once more.
    if (desktop() && !this.retried) {
      this.retried = true;
      this.retry = setTimeout(() => { if (document.hasFocus()) this.capture(); }, 1300);
    }
    // Browsers refuse for a moment after the lock is let go (Esc). That is no reason to give up on it.
    if (attempt.explicit && performance.now() - this.lostAt > RELOCK_WAIT) this.onFallback();
    else this.error.textContent = desktop() ? 'The mouse was not free yet. Click again.' : 'The browser held on to the mouse. Click again.';
  }

  sync(active: boolean, cinematic = false): void {
    if (this.active === active && this.cinematic === cinematic) return;
    this.cinematic = cinematic;
    this.active = active;
    if (!active) {
      clearTimeout(this.retry);
      this.retried = false;
      this.pending = undefined;
      this.error.textContent = '';
      this.release();
    }
    this.show();
    // The app needs no click of yours first.
    if (desktop() && active && document.hasFocus()) this.capture();
  }

  private release(): void {
    if (!this.locked || this.releasing) return;
    this.releasing = true;
    document.exitPointerLock();
  }

  reset(): void { this.view = { ...START_LOOK }; }
  private show(): void {
    this.gate.hidden = !this.active || this.locked || this.cinematic;
    if (!this.active || !this.locked || this.cinematic) this.dot.hidden = true;
  }

  drawReticle(p: { x: number; y: number; z: number } | null, w: number, h: number): void {
    this.dot.hidden = !p || !this.active || !this.locked || this.cinematic || p.z < -1 || p.z > 1 || p.x < 0 || p.y < 0 || p.x > w || p.y > h;
    if (p && !this.dot.hidden) {
      this.dot.style.left = `${p.x}px`;
      this.dot.style.top = `${p.y}px`;
    }
  }
}
