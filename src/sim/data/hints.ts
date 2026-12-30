/**
 * A scrap of paper in some of the puzzle rooms. It says very little: enough to set
 * someone thinking, never how it is done. Plain words only.
 */
import type { PuzzleKind } from '../dungeon/types';

export const HINTS: Record<PuzzleKind, readonly string[]> = {
  lamps: ['Oil is short. A slow keeper keeps one light.', 'Think of the round before you strike the first.'],
  crossed: ['Follow the chalk. No lamp stands alone.', 'What you light twice, you put out.'],
  ember: ['Flame goes where you carry it, but not through water.', 'The hearth keeps a fire the others have lost.'],
  plates: ['Stone weighs as much as a man.', 'Push the far one first, or regret it.'],
  signs: ['Each to its own mark.', 'A stone in the wrong place is no stone at all.'],
  bells: ['Somebody wrote it down, and not in here.', 'The bells answer only one order.'],
  echo: ['Listen. Then listen again.', 'They ask only what they have just said.'],
  count: ['Only what burns is counted.', 'When you have said it, hold your peace.'],
  floor: ['Look before you walk.', 'The safe stones do not move. Your memory does.'],
  steps: ['One foot on each, and never back.', 'Begin at the edge and leave no stone behind.'],
  waves: ['They rise in their turn, and rest in their turn.', 'Patience crosses where haste bleeds.'],
  wisp: ['Keep it company.', 'It will not wait for the slow.'],
  beam: ['Work back from the eye. A mirror can only turn the ray at a right angle.', 'A strike flips a mirror. Trace the lit path from the lens; some branches lead nowhere.'],
  impostor: ['One of them is short of breath.', 'Watch before you strike.'],
  pairs: ['Everything here has a twin.', 'Remember what you have seen.'],
  skulls: ['They were not all buried where they fell.', 'The box will not close while any are missing.'],
};
