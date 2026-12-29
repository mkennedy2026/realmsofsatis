# Campaign playtest contract

Stop after EACH realm for a complete runnable game build with direct selection, local launch instructions, hosted play, version and test evidence. Await player feedback before beginning the next realm. Dongs Depths first, then Griffins Graveyard, Pills Passage, Lazys Labrinth, then campaign and finale. Do not publish. Dutches art overhaul deferred. Raise visual fidelity substantially in new realms.

Every boss and mini-boss including Dutches and the final dragon: unique animated entrance on room encounter, name and epithet with sound cue, party-synchronized safe opening before damage, no duplicate trigger on rejoin. Reduced motion and muted audio must remain usable.

Dongs Depths: level number 2, seeded Dungeon via buildDongsDepths(seed) in src/sim/dungeon/dongs.ts. Same room role conventions: lair = Forgotten Miner (enemy ID minerboss), hall = King Dong (kingdong). Standard foes: deepminer, magmahound, crystalcrawler, furnaceguard, sentinelstone. Level 1 unchanged. Three fragments open the throne room. Simulation owns timings; renderer reads state only. Use existing room, snapshot, and collision conventions. Separate file ownership, tests before implementation, no agent commits.
