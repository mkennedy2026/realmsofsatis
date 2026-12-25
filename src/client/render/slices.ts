/** Slow drawing, done a little at a time between frames so that nobody feels it. */

/** Pauses wherever it may be put down and picked up again. */
export type Work = Generator<void, void>;

/** Does all that is left of it now. */
export function finish(work: Work): void {
  while (!work.next().done);
}

/** Gets on with it until the given time (performance.now). True once it is done. */
export function continueUntil(work: Work, until: number): boolean {
  do {
    if (work.next().done) return true;
  } while (performance.now() < until);
  return false;
}

/** The part of the world on the screen, in world pixels. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Whether a rectangle comes within `margin` of being on the screen. */
export function near(v: View, x0: number, y0: number, x1: number, y1: number, margin: number): boolean {
  return x1 > v.x - margin && x0 < v.x + v.width + margin && y1 > v.y - margin && y0 < v.y + v.height + margin;
}
