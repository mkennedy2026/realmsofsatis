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
  private readonly gate = el('aside', { class: 'mouse-look-prompt', hidden: '' });
  private readonly error = el('p', { role: 'alert' });
  private readonly dot = el('div', { class: 'shoulder-reticle', hidden: '', 'aria-hidden': 'true' });

  constructor(private readonly canvas: HTMLCanvasElement, onLost: () => void, private readonly onFallback: () => void) {
    const button = el('button', { type: 'button', click: () => this.capture(true) }, 'Capture mouse');
    const overhead = el('button', { type: 'button', click: () => this.onFallback() }, 'Use overhead view');
    const help = 'Move the mouse to look. Movement follows the camera. Ranged shots travel at chest height. Esc pauses.';
    this.gate.append(el('strong', {}, 'Third-person controls'), el('p', {}, help), button, overhead, this.error);
    canvas.parentElement!.append(this.gate, this.dot);
    document.addEventListener('pointerlockerror', () => this.failed(this.pending));
    document.addEventListener('pointerlockchange', () => {
      const lost = this.hadLock && !this.locked && !this.releasing;
      this.pending = undefined;
      this.releasing = false;
      if (this.hadLock && !this.locked) this.lostAt = performance.now();
      this.hadLock = this.locked;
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
    // Browsers refuse for a moment after the lock is let go (Esc). That is no reason to give up on it.
    if (attempt.explicit && performance.now() - this.lostAt > RELOCK_WAIT) this.onFallback();
    else this.error.textContent = 'The mouse was not captured. Click Capture mouse to try again.';
  }

  sync(active: boolean, cinematic = false): void {
    if (this.active === active && this.cinematic === cinematic) return;
    this.cinematic = cinematic;
    this.active = active;
    if (!active) {
      this.pending = undefined;
      this.error.textContent = '';
      this.release();
    }
    this.show();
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
