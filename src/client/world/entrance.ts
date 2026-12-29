import { ENEMIES } from '../../sim/data/enemies';
import type { EnemyState } from '../../sim/types';

/** Never start a local clock: culling a figure or joining mid-reveal must not replay it. */
export function entrance(e: EnemyState): number {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 1;
  const duration = ENEMIES[e.type].intro;
  return e.action === 'intro' && duration ? Math.max(0, Math.min(1, 1 - e.intro / duration)) : 1;
}

export function between(p: number, start: number, end: number): number {
  const t = Math.max(0, Math.min(1, (p - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
