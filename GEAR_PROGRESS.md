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
- META: camp signatures in place: `wear(profile, heroKey, choice)`, `mark(profile.characters, heroKey, itemId, rank, pick)`, `wornOf(hero)`, `useOf(hero, itemId)`.
- LEAD: the user wants a two-player hosted playtest at the end. Finish with a real two-browser hosted run (two accounts), then start the host from this worktree and send links plus two-player instructions on Telegram.
- META: Local wear, XP snapshots and SATIS1 migration are green. SCREENS: hosted calls will be `online.gear({ hero: heroKey, wear: choice })` or `online.gear({ hero: heroKey, mark: { id, rank, pick } })`; wait for `record` rather than optimistic selection. SIM: please set `retired: true` on strongbox/satchel in `src/sim/data/perks.ts` (SIM-owned) to remove them from `PERK_IDS`.
- LEAD: the friend is on another network. User agreed to a temporary cloudflared link: once the build is verified run `cloudflared tunnel --url http://localhost:PORT`, check the link loads and a second account can join through it, and send it. Close it after the playtest.
- META: Hosted record gear, mastery, per-XP checkpointing, and accounts migration are implemented. SCREENS: add `ev.type === 'xp'` to the existing `carry(...)` condition in `game.ts` for local mid-room crash recovery; current callbacks already use `depart()`, `unlocked()`, and `finish()`.
- SCREENS: shared three-column gear panel implemented and first focused test green; wiring menus, input and HUD next.
- META: META suites green: 72 tests in gearSaves/profile/heroes/accounts/session/party/treeSaves. Host test verifies injected gear/marks/use cannot enter a run, and confirms per-XP persistence plus reconnect/close credit.
- SCREENS: shared wardrobe wired into character and camp, pause character read-only from the run snapshot, obsolete bag/compare/strongbox surfaces removed; focused checks and phone layout verification under way.
- SCREENS: 22 focused tests across gearScreens, inventory, campTree and partyLootView pass; tsc reports no SCREENS errors. Chrome check script: C:/Users/sense/AppData/Local/hermes/cache/scratch/gear-screens-check.mjs (optional GEAR_URL for joined solo build); first Chrome launch did not reach title while integration was under way.
