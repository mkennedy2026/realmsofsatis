/** What each trade in the camp outside deals in, by its mark. */
export const STATIONS = ['class', 'arm', 'power', 'perk'] as const;

/** Comforts bought for good in the camp. They open more choices; none of them makes anyone stronger by itself. */
export type PerkId = 'dice' | 'token' | 'ware' | 'chart' | 'strongbox' | 'rite';

export interface PerkDef {
  name: string;
  note: string;
  price: number;
  /** No longer sold. It keeps its place so that old save codes still read, and whoever paid for it has their coins back. */
  retired?: boolean;
}

export const PERKS: Record<PerkId, PerkDef> = {
  chart: { name: "Surveyor's Chart", note: 'The merchant, the puzzles and the lairs are on your map from the start.', price: 120 },
  dice: { name: 'Loaded Dice', note: 'Twice in a run, turn down what you are offered and see something else.', price: 200 },
  token: { name: 'Parting Token', note: 'Choose one of three gifts as you go in.', price: 250, retired: true },
  ware: { name: 'Good Name', note: 'The merchant shows you a fourth thing, and it is always a power.', price: 300 },
  rite: { name: 'Rite of Return', note: 'In a party, your Paladin can raise the fallen without a revival stone, once every three minutes.', price: 350 },
  strongbox: { name: 'Strongbox', note: 'Keep one thing you found, and take it down with you next time.', price: 400 },
};
export const PERK_IDS = (Object.keys(PERKS) as PerkId[]).filter((id) => !PERKS[id].retired);
export const REROLLS = 2;
