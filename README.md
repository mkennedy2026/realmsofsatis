# Realms of Satis

A top-down medieval dungeon crawler, built with Phaser and TypeScript.
Four classes, one drowned keep in a black pine wood, and everything in it trying to kill you.

See [CHANGELOG.md](CHANGELOG.md) for what is in this release and
[ROADMAP.md](ROADMAP.md) for the way to online co-op.

## Play

| Action | Keys |
| --- | --- |
| Move | `W` `A` `S` `D` or arrows |
| Aim | Mouse |
| Strike | Left click or `J`. Hold, then let go, for a heavy blow |
| Shield, and parry | Right click or left `Shift` |
| Dodge roll | `Space` or `K` |
| Drink a flask | `Q` |
| Open a chest or door, take a thing, read a note | `E` or `F` |
| Inventory | `I` or `B` |
| Pause | `P` or `Esc` |
| Sound on or off | `M` |

Every key can be changed under Controls and sound in the menu. On a touch screen there is a
thumb stick and buttons: enough to try the game, but it is designed for
keyboard and mouse.

Level 1 of 5 is Dutches Dungeon. Find the three pieces of the captain's key, open his
hall, put him down and take the stair below. Clearing a room gives back some health.

| Class | Strike | Hold to strike hard | In place of the shield | Heals with |
| --- | --- | --- | --- | --- |
| Knight | Sword | Overhead cut, through armour | Shield and parry | Flasks |
| Paladin | Mace, half through armour | Smites the ground all round it | Shield and parry, which mends | Prayer, for everyone near |
| Mage | Ember | Ball of fire | Ring of cold: throws back, slows | Flasks |
| Archer | Arrow | Full draw, through everyone in line | Kick | Flasks |

The mage steps out of the world where the others roll. The thin third bar shows when a
ward or a kick is ready again.

- **Parry.** Raise the shield just before a blow lands, when the rim of the warning
  arc turns pale. It costs no stamina and leaves the attacker reeling.
- **Heavy blow.** Slow, but it goes through the front of armour.
- **Roll.** Nothing touches you in the middle of it.
- **Flasks.** Three, on the middle difficulty. A hit while drinking stops you.
- **Chests.** They stay shut while the room is guarded. Some hold a piece of the key,
  some a choice of boons, and one is not a chest.
- **Traps.** Spikes rattle before they rise. Blades can be rolled under. Both hurt foes.
- **Scrolls and notes.** Nine of them, with the story of the place and some advice. The
  pause menu keeps what you have read.
- **Loadout.** On the title screen, choose a weapon and something for the other hand.
  Heavier things hit or guard harder, but you walk and dodge slower, spend more stamina
  and get it back later. Lighter things do the opposite.
- **Spoils.** The dead sometimes leave a weapon or an offhand behind. No two are alike:
  stats, weight and name are rolled for each. They come common, uncommon, rare and
  legendary, and all but the common have one, two or three special traits. A shaft of
  light marks the two best sorts. Captains always leave something good.
- **Inventory.** It holds twelve things and stops the game while it is open. The numbers
  beside a thing compare it with what is in your hands.
- **Water.** It slows you, and it may not be empty.

What you will meet:

- **Skeleton**: slow and brittle, dangerous in numbers.
- **Bandit**: quick, circles you, darts in and out.
- **Crossbowman**: keeps his distance. Pillars and shields stop his bolts, and a
  parry sends them back.
- **Armored knight**: very hard to hurt from the front, unless with a heavy blow.
- **Drowned sailor**: rises out of the water and drags you in with a boathook.
- **The Flying Dutchman**: holds the Captain's Hall. The cutlass can be parried, the
  anchor cannot. Stand close when he whirls it, and step aside when he throws it.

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
  sim/        the game itself: no Phaser, no DOM, no clock of its own
    world.ts      Simulation: takes everyone's input, advances one tick, returns events
    combat.ts     swings, shields, armour, stagger
    player.ts     movement and actions for a player
    ai.ts         enemy behaviour (rush, skirmish, heavy, archer, boss, captain)
    loot.ts       chests, boons, the key and the doors it opens
    items.ts      making items, checking them, and what holding them does to a class
    gear.ts       what foes leave behind, the bag, and changing what is in your hands
    traps.ts      spikes and swinging blades
    collision.ts  walls and furniture
    nav.ts        path finding
    input.ts      checks every input before the rules see it
    data/         classes, enemies, arms, names, boons, notes and difficulty levels
    dungeon/      map format, a small map builder, and the levels
  net/        Session: the only thing the client talks to
  client/     Phaser: drawing, lighting, HUD, input; the menu; sound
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
`tools/art/arms.py`, then add its sheet to `client/render/frames.ts`, its height to
`actors.ts` and its picture with `render_portraits.py`. A class has a shield or a `skill`, and may shoot (`ranged`).

**A new enemy or a boss.** Add an entry to `sim/data/enemies.ts` and place it in a
room. A foe can have several attacks (`moves`), shaped as an arc, a slam, a charge, a whirl or a throw.
One that chooses between them wants its own `style` in `sim/ai.ts`; see the Dutchman,
and the Warlord of 1.1.0, who is still there but stands in no level.

**A new level.** Write a function like the one in `sim/dungeon/dutches.ts`, which makes
the map with a handful of calls (`room`, `carve`, `prop`, `water`, `chest`, `note`,
`spikes`, `enemy`), and name it in `sim/dungeon/levels.ts`.

**A new weapon, shield, focus or quiver.** Add it to `BASES` in `sim/data/arms.ts` and model
it in `tools/art/arms.py`: in `BUILD`, in the same place in the order, in `CARRIES`, and in
`hold` if it is not held like the others. Render its picture for the menus (`render_arms.py`),
the title screen (`render_portraits.py`) and each class that carries it
(`render_characters.py knight_flail`, then `pack.py knight_flail`). Menus, drops, names and
what is seen in their hands follow from that; a test says if a sheet is missing. Rarities, traits and what each foe drops are in the same file, and the
words names are made of are in `sim/data/names.ts`. Everything that asks what a player can
do asks `kitOf(player)`, which is the class's numbers with the gear applied.

**Anything else to wear.** A figure is drawn in layers: the class bare-handed, and each
thing it carries on a sheet of its own with the same frames, cut where the figure hides it.
A helmet or a cloak would be one more slot, one more layer in `client/render/actors.ts` and
one more sheet for each.

**A lobby, a shop, things kept between runs (not built yet).** An `Item` is plain data that
says everything about itself, so it can be saved, sold, or carried from one run into the
next. A game takes whatever a player brings (`addPlayer(id, class, brought)`), and
`cleanItem` refuses anything the game could not have made. `startingGear` in
`client/settings.ts` decides what is brought. Today that is always common.

## Rebuilding the art

The rendered images are already in `public/assets` (a build adds a mark to each name that
changes with its contents, see `tools/stamp.ts`), so this is only needed if a
model changes. It needs Python 3.11 or newer with `bpy` (Blender as a module),
`numpy` and `Pillow`.

```bash
cd tools/art
python3 render_environment.py
python3 render_characters.py   # every character and all they carry; hours on a CPU (see the file)
python3 pack.py
python3 render_portraits.py    # the title screen
python3 render_arms.py         # weapons and offhands, for the menus and the floor
```

The scripts that modelled what is new in 1.2.0 (the Dutchman, his anchor, the sailor,
the mimic, and the ship's props, chests and traps) were lost before they were committed.
Their finished images are here, but running `render_environment.py` and `pack.py` again
would overwrite `props` with a set that lacks them.

## Not in this version

Levels 2 to 5, online play, saving a game in progress, a lobby or a shop, and
generated dungeons.

## Credits

[Phaser](https://phaser.io) (MIT licence) and the Cinzel typeface (SIL Open Font Licence).
All figures, props and textures are generated by the scripts in `tools/art`.
