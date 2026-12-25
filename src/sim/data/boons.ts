/** What a treasure chest offers. A boon lasts until the run ends. */
export type BoonId = 'heart' | 'lungs' | 'edge' | 'timing' | 'flask' | 'brew' | 'boots' | 'plate' | 'leech' | 'riposte';

export interface BoonDef {
  id: BoonId;
  name: string;
  note: string;
}

/** The ones that change a number once do so in loot.ts; the rest are read where they matter. */
export const BOONS: Record<BoonId, BoonDef> = {
  heart: { id: 'heart', name: 'Oxheart', note: '30 more health.' },
  lungs: { id: 'lungs', name: "Diver's Lungs", note: '30 more stamina.' },
  edge: { id: 'edge', name: 'Whetted Edge', note: 'Everything you strike with does 20% more damage.' },
  timing: { id: 'timing', name: 'Steady Hand', note: 'Parrying is easier to time.' },
  flask: { id: 'flask', name: 'Spare Flask', note: 'Two more flasks, or prayers.' },
  brew: { id: 'brew', name: 'Strong Rum', note: 'Flasks and prayers heal half as much again.' },
  boots: { id: 'boots', name: "Deckhand's Boots", note: 'Getting out of the way costs much less stamina.' },
  plate: { id: 'plate', name: 'Riveted Plate', note: 'You take 15% less damage.' },
  leech: { id: 'leech', name: 'Blood Tithe', note: 'Every kill gives back 6 health.' },
  riposte: { id: 'riposte', name: 'Riposte', note: 'Staggered foes take 50% more damage.' },
};

export const BOON_IDS = Object.keys(BOONS) as BoonId[];
