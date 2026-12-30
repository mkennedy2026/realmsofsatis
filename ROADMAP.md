# Roadmap

| Stage | Objective | Status |
| --- | --- | --- |
| 1 | Single-player combat works reliably | Done in 1.0.0 |
| 2 | Separate game logic from rendering | Done in 1.0.0 |
| 3 | Build the multiplayer server | Next |
| 4 | Connect two players in one dungeon | |
| 5 | Synchronize enemies and combat | |
| 6 | Expand to four players | |
| 7 | Add persistent characters and progression | In the browser since 1.6.0. Accounts still to come |

## Where each stage starts

**1. Combat.** `npm test` covers the rules, and `npm run stress` plays 500 erratic
games checking that nothing breaks.

**2. Separation.** Everything in `src/sim` runs without Phaser or a browser, and a
test fails if that stops being true.

**3. Server.** A Node process that owns a `Simulation`, collects each player's
input and calls `step` 60 times a second. Needs a decision on where to host it:
GitHub Pages serves files only and cannot run a server.

**4. Two players.** An `OnlineSession` implementing `Session` in
`src/net/session.ts`, plus a way to create and join a game. The simulation already
accepts several players.

**5. Synchronizing.** Snapshots from the server, smoothed between updates on
screen. Enemies and combat are already decided in one place, so clients only draw
them. Movement prediction if it feels slow over a real connection.

**6. Four players.** The rules are tested with up to four. What is missing is
difficulty that scales with the party, and telling the knights apart.

**7. Persistence.** What is kept, what it costs and the save code are in
`src/meta/profile.ts`, without a browser or a disk. What is missing is accounts, a database
and a server that keeps the record itself instead of believing the player. Needs a decision on how players sign in.

## Long-term vision (HTML roadmap + level inspiration)

The supplied visual roadmap (labeled v1.7.1, so treat it as a vision reference rather than current status) lists a Warlock as planned; the current game already includes the Warlock, so that roadmap item is complete. It also calls for multiple selectable characters with appearance and armor customization; XP, leveling and skill trees; co-op for up to five; a central pre-dungeon village; five dungeons (Dutchess, Dongs, Griffins, Pills, Lazy); and the Spawn of Satis dragon beyond them. Its foundation list marks real-time 3D, four classes, procedural dungeons, 16 puzzles, loot/loadouts, powers/risky choices, unlock camp, save codes, and phone/computer support as built at the time.

Reconciliation with the player's later decisions: the central village is not the chosen hub; use small between-dungeon camps for quick preparation only. Although the dragon follows the five dungeons in the source vision, campaign length is selectable (3, 4, or 5 random distinct dungeons), then the separate dragon finale. “Loot/loadouts” in the source must not be read as permission for in-run gear drops: the player brings selected equipment and keeps individually earned persistent gold. The source's stated “built” items are historical claims, not verified current status. Keep visual customization, five realms, and the dragon as roadmap targets.

The separate realm outline adds a safe between-level campfire and merchant, and specifies biome, lore, enemy roster, mini-boss, final boss, and mechanics for Dongs Depths, Griffins Graveyard, Pills Passage, and Lazys Labrinth. It proposes an escalating sequence: survival → underground hazards → undead warfare → siege → spatial/illusion puzzles.

### Open direction decisions

- **Campaign structure:** before each run, the party chooses a 3-, 4-, or 5-dungeon campaign. The selected number of distinct dungeons is randomly ordered, with no repeats; every campaign ends with the Spawn of Satis finale. Boss XP scales with the selected campaign length, and campaign completion grants a larger XP bonus for longer campaigns. Longer campaigns are harder because they require more dungeons, not because enemies get an added difficulty multiplier.
- **Co-op:** five players is the maximum party size; duplicate classes are allowed in one party. Boss and campaign-completion XP are awarded equally to every player in the run.
- **Equipment and economy:** each character brings their chosen equipment into the campaign; gear is not discovered as in-run loot. Gold is earned individually and persists between campaigns; the between-dungeon merchant sells consumables/supplies, not equipment.
- **Campaign summary:** whenever a campaign ends, show each player's damage dealt, XP earned, gold earned, and enemies killed.
- **Rewards:** power-ups/upgrades are sparse, reset after each campaign, and occasionally offer a meaningful benefit-with-downside choice. Preserve the existing gold system. These are target requirements, not claims of implementation or verification.
- **Wipe:** if the whole party is defeated, that campaign ends; it does not resume from a camp.
- **Between-dungeon hub: a small safe camp after each dungeon**, with campfire and merchant as proposed in the level outline; no persistent central village hub. The camp is a quick preparation stop only: heal and buy limited/rotating consumables and supplies; no extra activities and no equipment shopping.
- **Character progression/customization: meaningful gameplay choices.** Appearance/armor customization should be paired with gear and progression choices that affect builds, not cosmetics alone. Build choices should become more committed over time; skill-tree/build choices are permanent, with no respec. Each player chooses and plays one character per run; multiple characters are alternate roster options/builds. XP, levels, and skill-tree progress persist between runs.
- **Camera and level structure:** use the approved third-person follow-camera direction, with a close default framing and a player-controlled zoom range that can zoom out a little farther while keeping the angle. Dungeons should be spatially multi-level, with traversable stairs and routes up and down between floors. Floors should be mostly separated by stairwells, with some overlooks connecting the spaces visually; they should not all open directly into one another. These are design targets; the camera screenshot is a prototype, not a shipped change.

Treat this as a destination, not a request to implement every system at once. Keep the milestone gate: finish and verify one realm at a time, give the user a full playable build after each realm, and wait for their playtest/approval before starting the next realm. Multiplayer gate requirement: when the first player enters a locked room, seal the alternate exits, keep that player's entrance open for the others, and lower it only after every living party member is inside.

### New roadmap reference and next milestone sequence

The user also supplied `Downloads/Realms of Satis development roadmap - Main.html` (displayed as “Development roadmap · BUILT · VERSION 1.7.1”). Its rendered content confirms the same high-level destination: real-time 3D, Knight/Mage/Archer/Paladin plus a Warlock (shown as planned in the snapshot, but already present in the current game), procedural layouts and puzzles, loot/loadouts, risky powers, unlock camp, save codes, phone/computer support; future character creation/appearance/armor customization, XP/leveling/skill trees, five-player co-op, a village, five randomly ordered dungeons and the Spawn of Satis dragon after all five. Treat the “built” and “playable now” labels as claims from that older roadmap snapshot, not current verification. Reconcile its village and fixed all-five sequence with later decisions above: small quick-prep camps, selectable 3/4/5 distinct random dungeons, then the separate dragon finale. No extra activities at camps; no in-run gear drops.

**Next work, in dependency order (not yet approved as implementation beyond the completed gate fix):**
1. Close the gate-fix validation gap: rerun the 500-game stress check to completion and witness a real two-player gate-room admission/room-clear scenario. The unit/integration suite and production build currently pass; the prior stress attempt was stopped after running over eight minutes, and live multiplayer was not verified. Preserve this as unverified until actually exercised.
2. Make a small playable camera-and-floor prototype on a disposable branch/worktree: third-person follow view at the approved angle, adjustable follow distance/zoom-out, one stairwell connecting distinct elevations, plus one overlook. Validate combat visibility, navigation, and multiplayer synchronization before converting the whole dungeon.
3. After the user approves that playable prototype, make multi-floor topology and camera behavior foundational shared systems, then produce the next realm one at a time. Finish each realm as a full playable build and pause for the user's playtest/approval before beginning another.

This sequence adds no new game-design decision: it uses the approved camera and multi-floor direction, makes the first unresolved validation task explicit, and keeps roadmap vision separate from shipped status.
