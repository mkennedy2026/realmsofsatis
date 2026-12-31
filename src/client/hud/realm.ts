/** What the display calls things that differ from one dungeon to the next. */
import type { Dungeon } from '../../sim/dungeon/types';

const KEEP = {
  opening: "Prepare in the gate court. Three key fragments open the captain's door.",
  door: "The captain's door",
  waiting: 'The captain is waiting.',
  explored: 'The captain will leave you more coin.',
  improves: 'Every one you find adds to the coin the captain leaves behind.',
  fallen: ['The Dutchman is drowned', 'Under the great hatch, a stair goes down.'],
} as const;

const DEPTHS: Record<keyof Omit<typeof KEEP, 'fallen'>, string> & { fallen: readonly [string, string] } = {
  opening: 'Three key fragments open the throne door.',
  door: 'The throne door',
  waiting: 'King Dong is waiting.',
  explored: "King Dong's hoard will be the richer for it.",
  improves: "Every one you find adds to King Dong's hoard.",
  fallen: ['King Dong has fallen', 'A way out opens before his throne.'],
};

export const wordsFor = ({ realm }: Dungeon) => (realm === 'depths' ? DEPTHS : KEEP);
