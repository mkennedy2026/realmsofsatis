# Gear for the run (branch campaign/gear, worktree realmsofsatis-gear)

No push. Never touch main, or the other worktree at C:/Users/sense/Projects/realmsofsatis (the user is playtesting from it).
Approved source: C:/Users/sense/Downloads/Satis-Heroes-Pitch.html, section 3 and decision 2.

## What it is
- In camp a hero picks three things: a suit, a weapon and an offhand. A warlock picks a suit, a staff and what they raise.
  A warlock's offhand is always the grimoire.
- They stay until the run ends. No item is found, dropped, bought or swapped in a run. No bag.
- Chests give powers, flasks and coins. Nothing else gives items either.
- Whatever is worn earns `use` equal to the hero's XP from the run. Rank II at 250, III at 900. Each rank is a pick of one of
  two marks (src/sim/data/worn.ts). Marks can be changed free in camp. Ranks belong to the hero.
- Starting makes and suits are free. The others cost 70 coins, once per account (as arms do now).

## Contract (src/sim/data/worn.ts holds all types and numbers; the lead owns it, ask by noting it in your report)
- `PlayerState.worn: Worn`. `kitOf` takes `worn?: Worn` (missing = usualWorn) and must include it in its cache.
- `World.addPlayer(..., unlocked)`: `Unlocked` gains `worn?: Worn`. `brought` keeps giving weapon and offhand, always plain.
- `src/meta/characters.ts`: `Character.suit?: SuitId`, `raise?: RaiseId`, `mastery?: Partial<Record<WornId, Mastery>>`;
  `arms` stays. Exports:
  - `wornOf(c: Character): Worn` with only marks the `use` has earned
  - `wear(all, who, choice: { suit?: SuitId; raise?: RaiseId; weapon?: BaseId; offhand?: BaseId }): boolean`
  - `mark(all, who, id: WornId, rank: 2 | 3, pick: Mark): boolean`
  - `useOf(c: Character, id: WornId): number`
  - `teach` also credits `use` for what was worn on that run
- `src/meta/profile.ts`: `Unlock` gains `suit:${SuitId}` and `raise:${RaiseId}` appended at the END of ROLL.
- Net: `ToHost` gains `{ t: 'gear'; hero?: string; wear?: ...; mark?: { id: WornId; rank: 2 | 3; pick: Mark } }`; the host checks it,
  stores it, answers with `record`. The host builds `worn` for a run from its own record, never from the browser.
- Old saves and codes must load. Refund the price of an owned `arm:deathshead` / `arm:soullantern` and of strongbox/satchel, once.
  A saved strongbox item becomes coins: common 10, uncommon 25, rare 60, legendary 150.

## Owners (touch only your own files; others are editing at the same time)
- SIM (Opus): src/sim/** except data/worn.ts; src/client/world/** and src/client/audio/** only where servants or drops need it;
  sim tests, tests/bot.ts, tests/trial*.ts.
- META (Sol): src/meta/**, src/net/**, server/**, src/client/progress.ts, src/client/settings.ts;
  heroes, profile, accounts, session, party, treeSaves tests, new tests/gearSaves.test.ts.
- SCREENS (Luna): src/client/menu/**, src/client/hud/**, src/client/game.ts, src/client/input/**;
  campTree, inventory (rewrite or retire), partyLootView tests, new tests/gearScreens.test.ts.

## Notes from workers (append here, one line each)
