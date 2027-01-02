# Realms of Satis

A medieval dungeon crawler with overhead and third-person views, built with three.js and TypeScript.
Five classes, one drowned keep in a black pine wood, and everything in it trying to kill you.

See [CHANGELOG.md](CHANGELOG.md) for what is in this release and
[ROADMAP.md](ROADMAP.md) for the way to online co-op.

## Hero portraits and appearance

New heroes use their class sculpt by default. Select Original to restore its hair, beard or dyes. Saved heroes keep their previous choices. The host supplies the selected appearance to the party.

Heads adapt [Infinite, 3D Head Scan by Lee Perry-Smith](https://www.triplegangers.com/), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via [Three.js](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/LeePerrySmith). Changes include facial structure, skin, eyelids, eye globes, hair, retopology and texture baking.

## Heroes

A roster holds persistent characters, each with a class, appearance, experience and progression.
Choose one hero for a run; class-specific tier choices and equipped abilities shape its build.
In hosted play, hero progress and loadouts are saved by hero identity. In co-op combat, enemies and bosses can switch to a different player who is dealing more recent damage, so the first player to draw their attention won't necessarily keep it.

## Play

| Action | Keys |
| --- | --- |
| Move | `W` `A` `S` `D` or arrows |
| Aim | Mouse |
| Strike | Left click or `J`. Hold, then let go, for a heavy blow |
| Shield, and parry | Right click or left `Shift` |
| Dodge roll | `Space` or `K` |
| Drink a flask | `Q` |
| Use your ability, once you have learned one | `R` |
| Open a chest or door, take, buy or read a thing | `E` or `F` |
| Choose a gift or a power | Click it, or `1` `2` `3` |
| Inventory | `I` or `B` |
| Map | `M` or `G`. On a touch screen, tap the map in the corner |
| Pause | `P` or `Esc` |
| Sound on or off | `N` |

Every key can be changed under Controls and sound in the menu. On a touch screen there is a
thumb stick and buttons: enough to try the game, but it is designed for
keyboard and mouse.

Levels 1 and 2 of 5 are Dutches Dungeon and Dongs Depths; switch between them on the title screen. In Dutches Dungeon, find the three pieces of the captain's key, open his
hall, put him down and take the stair below. Every room you clear gives back a quarter of the health you are missing, and a harder one gives back half.

Dongs Depths defaults to an over-the-shoulder view in solo mouse-and-keyboard play. Move the mouse to look and aim; movement follows the camera. Ranged shots still travel at chest height. Use **Camera distance** and **Look sensitivity** under **Controls and sound** to tune the view. Dutches Dungeon, parties, and touch play retain the overhead view. If mouse capture is blocked or a controller is used, Dongs Depths uses the overhead view too. Your normal heroes and progress carry over.

The dungeon is put together anew for every run, with about twenty rooms in different shapes.
You do not have to see them all, but it pays to. When you fall the run is over, but the
coins you found come home with you.

| Class | Strike | Hold to strike hard | In place of the shield | Heals with |
| --- | --- | --- | --- | --- |
| Knight | Sword | Overhead cut, through armour | Shield and parry | Flasks |
| Paladin | Mace, half through armour | Smites the ground all round it | Shield and parry, which mends | Prayer, for everyone near |
| Mage | Ember | Ball of fire | Ring of cold: throws back, slows | Flasks |
| Archer | Arrow | Full draw, through everyone in line | Kick | Flasks |
| Warlock | Shadow bolt | A bolt that goes through and drinks life | Raises a dead servant, two at most | Flasks |

The mage steps out of the world where the others roll. The thin third bar shows when a
ward or a kick is ready again.

- **Parry.** Raise the shield just before a blow lands: watch the attacker's arm. It costs no stamina and leaves the attacker reeling.
- **Heavy blow.** Slow, but it goes through the front of armour.
- **Roll.** Nothing touches you in the middle of it.
- **Flasks.** Three, on the middle difficulty, and no more than that can be carried until you buy room for them
  at the camp. Barrels, boxes and chests drop them: walk over one to pick it up. A hit while drinking stops you.
- **Chests.** They stay shut while the room is guarded. Some hold a piece of the key,
  some a choice of gifts, and one is not a chest.
- **Gates.** In three of the rooms, in the lesser boss's den and in the captain's hall, iron bars
  drop behind you. They lift when everyone inside is dead. In the three, the rest of them come when
  the first are nearly done for.
- **Exploring.** The map shows what you have seen, and marks chests nobody has opened. Every
  room you find adds to the coins the captain leaves behind.
- **Traps.** Spikes rattle before they rise. Blades can be rolled under. Both hurt foes.
- **Scrolls and notes.** Nine of them, with the story of the place and some advice. The
  pause menu keeps what you have read.
- **Loadout.** On the title screen, choose a weapon and something for the other hand.
  Heavier things hit or guard harder, but you walk and dodge slower, spend more stamina
  and get it back later. Lighter things do the opposite.
- **Spoils.** What you set out with stays until the run ends, and nothing to hold or wear is found on the
  way. Chests give powers, gifts, flasks and coins. The dead have a purse, and sometimes a flask.
- **Water.** It slows you, and it may not be empty.

### What makes each run different

- **Powers.** There are 38. A room that locked behind you, a puzzle, a stronger foe or a cursed chest
  leaves you a choice of three, yours until the run ends. Each hangs on something you
  already do: a blow, a heavy blow, a parry (or a skill), a dodge, a kill. They come in four
  families: fire, cold, blood and storm. Six pairs turn up only when you have a power of both
  their families, and each class has three of its own. What you have makes more of the same
  likelier, so a run can become something.
- **Gifts.** Ten small, plain ones, from chests: more health, another flask, a harder blow.
- **The key.** One piece is kept by a lesser boss, one is behind a puzzle, and one is in some other room.
- **Puzzles.** Three of these four are in each dungeon. All can be done alone, and friends make them quicker.
  *The Lamp Room*: have all four alight before the first goes out.
  *The Bell Room*: the order is carved on a stone in another room, and a wrong bell wakes the dead.
  *The Weighing Room*: something heavy on each plate at once. You weigh enough.
  *The Spiked Floor*: the way across is shown for a moment, and then you have to remember it.
- **A lesser boss.** The Warlord, the Bonecaller, or the Iron Twins.
- **Stronger foes.** Two to a dungeon. Swift, stout, hungry, or warding the rest.
- **Odd rooms.** Some are gilded, frenzied, unlit, hallowed or volatile. It is said as you walk in.
- **Bargains.** A cursed chest pays well and costs you something for two rooms. Of two vaults
  you may open one. A blood altar gives a power for a fifth of your health.
- **The trader.** Coins spent there do not come home, but you may need the flask.
- **A thief, or a spring.** Some dungeons have one where others have the altar.

### The camp

Coins buy more to choose from, not more strength: four classes, eighteen weapons and
offhands, twenty-four powers and seven comforts. Spend them on the title screen, or at the four
trades by the road before you go in.

All of it is kept in your browser, on that device. Clearing the browser's data deletes it, and some browsers
do that by themselves after a while. **Save code**, in the camp, gives you a short text that
holds everything. Keep it somewhere, and paste it in to get it all back, there or on another device.

### Levels and skills

Each class has a level of its own, up to 20, and keeps what it learned whether you win or fall. Every
level gives a point for the **Skills** page of the camp. There are three branches to a class, and in each of
them three small gains, two skills that change how a fight goes and an ability. One ability at a time goes on its button.
Skills open as you put more into their branch, and you can take every point back whenever you are out of the dungeon.

Foes do not grow with you, and no number of yours grows by much more than a tenth.

### What you will meet

- **Skeleton**: brittle, but they spread out to get round you, and leap at anyone who backs away.
- **Bandit**: circles you, darts in and out, throws a hatchet if you keep off, and runs to
  his friends when he is badly hurt.
- **Crossbowman**: keeps his distance and does not stand still. Pillars and shields stop his
  bolts, and a parry sends them back.
- **Armored knight**: very hard to hurt from the front, unless with a heavy blow. He keeps to
  his post, and puts his shoulder down and charges if you shoot at him. Let him meet a wall.
- **Drowned sailor**: follows you under the water, comes up beside you, and goes back when you leave it.
- **The Bonecaller**: throws bones in a fan, raises the dead, goes to earth and comes up beside you.
  What he raised falls with him.
- **The Iron Twins**: two of them with long axes, hard to hurt from the front. When one falls
  the other fights faster.
- **The Warlord**: a war hammer whose slam cannot be parried, and a charge. Let him meet a wall too.
- **The Flying Dutchman**: holds the Captain's Hall. The cutlass can be parried, the
  anchor cannot. Stand close when he whirls it, and step aside when he throws it.

In the second half of a dungeon all but the bosses are tougher.

## Windows app

A single `.exe` to send to friends: no browser and nothing to install. It plays alone offline, and under
**Play with friends** one player presses **Host a game** and sends the invite code; the others paste it
under **Join a game**. A new code can take a few minutes to start working (the bar says when it is
ready). F11 is full screen, F2 hides the bar at the top. The exe is not signed, so Windows may warn
about it: **More info**, then **Run anyway**. Saves are kept in `%APPDATA%\Realms of Satis`, apart
from any in a browser.

Friends do not need the app to join: on the public website, **Join a friend’s game** on the title screen
takes the same invite code.

To build it (on Windows): `npm ci`, then in `desktop/`: `npm ci` and `npm run dist`. The result is
`desktop/release/RealmsOfSatis-<version>.exe`. The build downloads Cloudflare's `cloudflared` release
named in `desktop/cloudflared.json` and checks it against that checksum.

## Play together

Up to five players can share a run. One computer is the host: it runs the game, and everyone, the host included,
plays it in a browser. It needs [Node](https://nodejs.org) 22 or newer.

A run ends only when everyone has fallen. Stand beside a fallen companion and hold **Use** for four seconds to raise them without an item. Moving or taking a hit interrupts the attempt. A revival stone raises one ally on the first press and is spent. A Paladin with Lay on Hands can instantly raise fallen allies in range; the Rite of Return perk also offers a quick individual revive.

In ordinary combat rooms, any bars stay open until all living party members stand at the gathering stone and hold **Use** together. Enemies can chase through open gates. Boss rooms keep their entrance sequences. Open **Pause → Run summary** to see your powers, curse, gear, health, flasks, XP and gold. Once you have fallen, left and right (or the arrows and portraits on screen) choose whom you watch.

On Windows, double-click `host.bat`. On a Mac or Linux, run `sh host.command`. Either one installs what is
needed the first time, builds the game and starts it. (By hand: `npm ci` once, then `npm run host`.)
Keep the window open while you play. It prints:

- **Your link**, which makes you the host. Only the host begins a run.
- A link for **your phone**, to host from it while the computer does the work.
- A link for **friends on the same Wi-Fi**.

For friends elsewhere, install [cloudflared](https://developers.cloudflare.com/tunnel/downloads/), run
`cloudflared tunnel --url http://localhost:8080` in a second window and send them the link it prints.
The link changes every time, and no router setting is needed. It is meant for trying things out and
promises no uptime. If the computer asks about its firewall, allow the game on private networks.

Everyone makes an account the first time. Accounts are kept in `saves/accounts.json` on the host's computer;
copy that file to keep them safe. On the local network the password travels unencrypted, so use one that is
used nowhere else. To bring progress over from the public link, copy the save code at the camp there and
paste it at the camp here.

## Run it locally

Needs Node 20.19 or newer.

```bash
npm install
npm run dev        # play at the address it prints
npm test           # rules tests, including a scripted player who plays it through
npm run stress     # 500 erratic games, a couple of minutes
npm run build      # type-check and build into dist/
```

## How the code is laid out

```
src/
  sim/        the game itself: no drawing, no DOM, no clock of its own
    world.ts      Simulation: takes everyone's input, advances one tick, returns events
    combat.ts     swings, shields, armour, stagger
    player.ts     movement and actions for a player
    ai.ts         how each kind of foe fights
    bosses.ts     the Dutchman, the Warlord and the Bonecaller
    senses.ts     what foes can see and reach
    powers.ts     what each power does
    offers.ts     what is put in front of someone to choose from
    loot.ts       chests, coins, what foes leave behind, the key and the doors it opens
    things.ts     altars, springs, the trader's wares, relics, the trades in the camp
    puzzles.ts    lamps, plates, bells and the spiked floor
    items.ts      making items, checking them, and what holding them does to a class
    traps.ts      spikes and swinging blades
    collision.ts  walls and furniture
    nav.ts        path finding
    input.ts      checks every input before the rules see it
    dice.ts       chance that can be repeated from a seed
    data/         classes, enemies, arms, names, boons (gifts and powers), perks, coins and
                  prices, hazards (odd rooms, stronger foes, curses), notes, difficulty levels
    dungeon/      map format, a small map builder, the levels, and how one is generated:
                  shapes.ts (rooms), layout.ts (where they go), site.ts (furnishing),
                  kinds.ts (rooms to fight in), special.ts (puzzles, the trader, vaults, dens),
                  dutches.ts (the level itself)
  meta/       what is kept between runs: coins, unlocks and the save code. Also no DOM
  net/        Session: the only thing the client talks to
  client/     three.js: the 3D world (world/), the HUD (hud/), input; the menu and the camp; sound
tools/art/    Blender scripts that model and render every figure and prop
tests/        rules and stress tests
```

The rule that keeps it extendable: **`sim/` decides what happens, `client/` only
draws it.** The client sends a `PlayerInput` and draws whatever `WorldState`
comes back, reacting to the list of events (hit, block, death, room cleared).

## Extending it

**Multiplayer (not built yet).** The groundwork is in place: the simulation holds
any number of players (`addPlayer`, `removePlayer`), runs at a fixed 60 ticks a
second, keeps its random number seed inside its state, and can be saved and
restored (`snapshot`, `restore`). What is left to write:

1. A server that imports `src/sim`, collects each player's input and calls `step`.
2. An `OnlineSession` implementing the `Session` interface in `src/net/session.ts`:
   send input, receive snapshots, draw between them.
3. A lobby for 2 to 4 players, and difficulty that scales with the party.

Client-side prediction would come after that, if movement feels slow over a real
network.

**A new class.** Add its numbers to `sim/data/classes.ts` and its id to `ClassId`,
model it bare-handed in `tools/art/characters.py`, say what it carries in `CARRIES` in
`tools/art/arms.py`, bake it with `tools/art/bake_figures.py` and render its picture with
`render_portraits.py`. A class has a shield or a `skill`, and may shoot (`ranged`).

**A new enemy or a boss.** Add an entry to `sim/data/enemies.ts` and place it in a
room. A foe can have several attacks (`moves`), shaped as an arc, a slam, a charge, a whirl or a throw.
One that chooses between them wants its own `style` in `sim/ai.ts`; see the Dutchman and the
Bonecaller. A lesser boss also needs a den in `LAIRS`, in `sim/dungeon/special.ts`.

**A new power or gift.** Describe it in `sim/data/boons.ts` and give it its effect in
`sim/powers.ts`, or in `take` in `sim/offers.ts` if it only changes a number once. A power is
free from the start (`FREE_POWERS`) or has to be bought (`ROLL`), both in `meta/profile.ts`.

**Something new to unlock.** Add it to the end of `ROLL` in `meta/profile.ts`. Save codes
hold a list of numbers in that order, so nothing in it may ever be moved or taken out.

**A new kind of room.** Add it to `sim/dungeon/kinds.ts`: its name, the shapes it may take,
and a function that furnishes it. One that is more than a fight goes in `special.ts`, and a
puzzle also needs its rules in `sim/puzzles.ts` and a way to be solved alone. `npm test` builds two dozen dungeons and checks that everything in
them can be reached; `DUNGEONS=500 npx vitest run tests/generate.test.ts` checks more.

**A new level.** Write a function that takes a seed and returns a map, like the one in
`sim/dungeon/dutches.ts`, and name it in `sim/dungeon/levels.ts`.

**A new weapon, shield, focus or quiver.** Add it to `BASES` in `sim/data/arms.ts` and model
it in `tools/art/arms.py`: in `BUILD`, in the same place in the order, in `CARRIES`, and in
`hold` if it is not held like the others. Then bake the arms sheet (`bake_arms.py`) and render its
picture for the menus (`render_arms.py`). Menus, drops, names and what is seen in their hands follow
from that. Rarities, traits and what each foe drops are in the same file, and the words names are
made of are in `sim/data/names.ts`. Everything that asks what a player can do asks `kitOf(player)`,
which is the class's numbers with the gear applied.

**Things kept between runs.** `meta/profile.ts` holds all of it and knows nothing of
browsers, so a server could keep it instead; `client/progress.ts` puts it in the browser's
storage. An `Item` is plain data that says everything about itself, so it can be saved, sold,
or carried from one run into the next. A game takes whatever a player brings
(`addPlayer(id, class, gear, unlocked)`), and `cleanItem` refuses anything the game could not
have made. A save code can be made up by whoever takes the trouble. That is fine for playing alone,
and it means that a server must not trust one.

## Rebuilding the art

The models and their pictures are already in `public/assets` (a build adds a mark to each name that
changes with its contents, see `tools/stamp.ts`), so this is only needed if a model changes. It needs
Python 3.11 or newer with `bpy` (Blender as a module), `numpy` and `Pillow`. `tools/art/bake_all.sh`
runs all of it, which takes hours on a CPU; each `bake_*.py` script also makes one thing at a time and
says how at its top.

## Not in this version

Levels 3 to 5, online play, and saving a game in progress.

## Credits

[three.js](https://threejs.org) (MIT licence) and the Cinzel typeface (SIL Open Font Licence).
All figures, props and textures are generated by the scripts in `tools/art`.
