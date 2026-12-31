/**
 * The name and epithet put up while a boss makes his entrance. All of it comes from the state and not from the
 * event that began it, so that someone who has just come back, or has a menu in the way, sees what is left of it.
 */
import { ENEMIES } from '../../sim/data/enemies';
import type { WorldState } from '../../sim/types';
import { Pen, Words } from './pen';

export interface BossIntro {
  /** The same for as long as the one entrance lasts. */
  key: string;
  name: string;
  epithet: string;
  /** The whole of it, how much has gone and how much is to come. */
  seconds: number;
  elapsed: number;
  left: number;
}

export function bossIntroOf(state: WorldState, roomId?: number): BossIntro | null {
  const boss = state.enemies.find(e => (roomId === undefined || e.roomId === roomId) && e.action === 'intro' && e.intro > 0 && ENEMIES[e.type].boss);
  if (!boss) return null;
  const { name, epithet = '', intro = boss.intro } = ENEMIES[boss.type];
  return { key: `${boss.roomId}:${boss.id}`, name, epithet, seconds: intro, elapsed: Math.max(0, intro - boss.intro), left: boss.intro };
}

/** Whether the system asks for less movement. */
export const prefersReducedMotion = (): boolean => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** 0..1 over a stretch of seconds, easing to a stop. */
const eased = (t: number, over: number): number => 1 - (1 - Math.max(0, Math.min(1, t / over))) ** 3;

/** The name across the upper part of the screen, a rule drawn out under it, and then the epithet. */
export class BossCard {
  private readonly pen: Pen;
  private readonly name: Words;
  private readonly epithet: Words;

  constructor(g: CanvasRenderingContext2D) {
    this.pen = new Pen(g);
    const make = (color: string) => new Words(g, 16, color, 'Cinzel, "Trajan Pro", Georgia, serif').setOrigin(0.5, 0).setAlign('center');
    this.name = make('#ecdcb4');
    this.epithet = make('#c9b58c').setItalic();
  }

  /** still: nothing slides or grows, it only comes and goes. */
  draw({ name, epithet, elapsed, left }: BossIntro, width: number, height: number, u: number, still: boolean, lower = false): void {
    const out = Math.min(1, left / 0.45);
    const shown = still ? 1 : eased(elapsed, 0.6);
    const [x, top] = [width / 2, height * (lower ? 0.73 : 0.24)];
    this.name.setText(name).setFontSize(Math.round(Math.min(42 * u, width * 0.07))).setWrap(width - 30 * u).setAlpha(shown * out);
    this.name.setPosition(x, top + (1 - shown) * 18 * u);
    const under = top + this.name.height + 8 * u;
    this.epithet.setText(epithet).setFontSize(Math.round(Math.min(19 * u, width * 0.045))).setWrap(width - 30 * u).setPosition(x, under + 8 * u);
    this.epithet.setAlpha((still ? 1 : eased(elapsed - 0.5, 0.5)) * out);
    this.pen.fillStyle(0x0c0908, 0.55 * shown * out).fillRect(0, top - 14 * u, width, under - top + this.epithet.height + 30 * u);
    const rule = Math.min(420 * u, width * 0.7) * (still ? 1 : eased(elapsed - 0.15, 0.8));
    this.pen.fillStyle(0xb98f3c, out).fillRect(x - rule / 2, under, rule, 2 * u);
    this.name.draw();
    this.epithet.draw();
  }
}
