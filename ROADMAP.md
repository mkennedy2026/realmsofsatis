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
