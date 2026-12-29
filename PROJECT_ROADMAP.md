# Realms of Satis — roadmap alignment

This file aligns the supplied visual roadmap (`Realms of Satis development roadmap - Main.html`) with the repository at version 1.14.0. The visual is explicitly labeled **Version 1.7.1** and its “planned” labels are historical; do not treat them as current status without checking code and changelog.

## Roadmap intent

The visual roadmap lays out the intended player journey: a polished foundation; more character identity and class choice; persistent character growth; five-player co-op; a village/staging area; five distinct dungeons in changing order; and a final dragon, the Spawn of Satis. It names the five dungeons as Dutches Dungeon, Dongs Depths, Griffins Graveyard, Pills Passage, and Lazys Labrynth.

## Status against repository 1.14.0

| Roadmap item | Current evidence | Status |
| --- | --- | --- |
| Real-time 3D foundation, core four classes, randomized dungeon layout, puzzles, gear/loadouts, powers, camp unlocks, save codes, phone/computer | README, changelog through 1.7.x, current client and simulation | Implemented in current game; foundation card is stale as a version/status snapshot |
| Warlock class | `CHANGELOG.md` 1.12.0; `src/sim/data/classes.ts`; `public/assets/warlock.*` | Implemented |
| XP, leveling and skill trees | `CHANGELOG.md` 1.13.0–1.14.0; `src/sim/experience.ts`, `src/sim/data/skills.ts`; README “Levels and skills” | Implemented, including hosted XP recorded by host |
| Five-player co-op | `CHANGELOG.md` 1.8.0–1.10.0; README “Play together” | Implemented (hosted play; host setup/link required) |
| Character creation / multiple named characters | No clear evidence in current docs/code; persistence is accounts, coins/unlocks, and class-specific progress | Still unconfirmed/not implemented as described; distinguish “classes/profiles” from user-created character roster |
| Choose/customize armor appearance | Gear/loadouts and class models exist, but no evidence of a cosmetic armor creator or appearance editor | Still unconfirmed/not implemented as described |
| Village before each dungeon | Camp/trades exist on the title screen/before a run, but no in-world central village is documented | Partially covered by camp concept; village itself remains unimplemented/unconfirmed |
| Five dungeons, variable order | README says Level 1 of 5; current `src/sim/dungeon/levels.ts` and `src/sim/dungeon/dutches.ts` define the playable level; `ROADMAP.md` and README say Levels 2–5 are not in this version | Future content. Current evidence does not support random order across five completed dungeons |
| Spawn of Satis final dragon | No evidence in current roadmap, changelog, or source search | Future/undefined; do not treat as committed scope beyond the visual roadmap |

## Campaign vision captured from the interview

- The intended game is a finite, story-forward campaign of five realms in the Satis region, ending with the Spawn of Satis, a dragon overlord who lives in hell.
- Each full campaign visits all five dungeons, with their order shuffled each time; difficulty and rewards should adapt. Solo and hosted co-op for up to five players should both support the full campaign.
- Players travel between dungeon realms through portals. The between-level structure is **one persistent playable 3D village**, plus smaller temporary safe camps inside/between realms for regrouping, recovery, and supplies.
- A “dungeon” and a “realm” are the same thing: exactly five realms total. Each full campaign visits all five, in shuffled order, and the dragon is gated until all five are complete.
- Dutches Dungeon is the first-built realm, and its current boss, the Flying Dutchman, is one of the five realm bosses.
- Each account should support multiple named, customizable heroes, including multiple heroes of the same class; each hero has independent XP, skill build, appearance, and loadout. Armor includes visual customization and gameplay-affecting equipment. XP/leveling unlocks skill-tree choices and build options, with modest power growth; skill should matter more than accumulated power.
- Campaigns should resume from their last safe camp after interruption or party wipe, preserving completed realms and carried state.
- Story/lore should be prominent, not merely incidental flavor.

## Canonical direction: five realm briefs

The user confirmed that the four supplied outlines after Dutches Dungeon are canonical direction unless revised. They are product requirements for the intended campaign, not yet implemented code requirements:

| Realm | Visual identity and challenge | Proposed ruler / boss | Possible mechanics |
| --- | --- | --- | --- |
| Dongs Depths | Subterranean kingdom: lava rivers, crystal caverns, mines, stone fortresses, machinery; environmental hazards | King Dong, corrupted by buried ancient power; mini-boss Forgotten Miner | Redirect lava, activate mining machinery, collapsing bridges, hidden crystal chambers |
| Griffins Graveyard | Gothic cemetery, ruined cathedrals, mausoleums, crypts, spectral green fire; undead warfare | Griffin the Undying, a fallen knight bound to the dead; mini-boss Headless Knight | Ancient bells, tomb crests, spectral torches, sealed crypts |
| Pills Passage | Snowy mountain pass, fortified castles, frozen bridges, watchtowers, siege equipment; defensive warfare | Pill the Betrayer, former royal commander; mini-boss Iron Executioner | Trebuchets, defensive towers, thawed bridges, armories, siege encounters |
| Lazys Labrinth | Magical maze with shifting corridors, floating stairs, mirrors, portals, impossible architecture; spatial puzzles and illusions | Lazy the Architect, space/time-manipulating sorcerer; mini-boss False Knight | Shifting paths, mirror rooms, portals, illusion encounters |

The between-level outline also specifies a campfire for recovery, a merchant for health potions/consumables, and a combat-free regrouping space. This complements the persistent village: smaller temporary safe camps exist inside/between the realms. Each realm is one long generated dungeon ending in its ruler boss, with one mini-boss. All five shuffled-order realms must be completed before the Spawn of Satis. The four realm briefs and named bosses are canonical direction unless revised.

## Recommended project-plan sequence

1. **Keep the existing vertical slice stable.** Preserve the separation between simulation, rendering, networking, and persistence; retain the test/stress/build gates.
2. **Decide the player identity model.** Specify whether “multiple characters” means multiple saved heroes per account, class-specific progression slots, or both. Define appearance/cosmetic armor scope and save-code/account migration before implementation.
3. **Define the between-run hub.** Decide whether the existing camp grows into an in-world village or stays a menu; specify party assembly, services, and how the next dungeon is chosen.
4. **Build and validate levels 2–5 individually.** Give each a distinct theme, enemy/puzzle mix, boss, rewards, and a seeded generation contract. Add reachability/generation and playthrough tests per level before enabling the five-dungeon route.
5. **Add run-level route selection.** Only after all five levels are playable, implement the team’s dungeon order and preserve deterministic/rejoin-safe state for hosted play.
6. **Design the final encounter last.** Define the Spawn of Satis’ narrative, mechanics, and prerequisites after the five-level campaign is established.

## Source-of-truth rules

- Treat `CHANGELOG.md`, current source, and tests as implementation evidence; the visual HTML is a product-intent snapshot dated by its own Version 1.7.1 label.
- Treat `ROADMAP.md` as the active technical roadmap for networking/persistence unless it is deliberately revised. It currently conflicts with version 1.14.0 by saying multiplayer is “Next” and describing several delivered features as incomplete; reconcile it before using it for new task planning.
- Do not silently promote roadmap artwork/copy to shipped claims. Correct visible roadmap copy only when its owner confirms the intended scope/status.
- Keep this document local unless explicitly asked to commit or publish it.

## Cross-check notes

- The image spells “Dutches Dungeon,” “Dongs Depths,” and “Lazys Labrynth.” The repository consistently calls the playable level **Dutches Dungeon**. Verify intended spelling of the other names before they become code identifiers or public copy.
- The visual’s “one dungeon playable, four to come” matches the current README and `ROADMAP.md` statements about Levels 2–5, but its other planned labels are outdated: Warlock, five-player co-op, XP, and skill trees are now in the changelog as implemented.
