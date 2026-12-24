# Realms of Satis

A top-down medieval dungeon crawler, built with Phaser and TypeScript. One
knight, one keep in a black pine wood, and everything in it trying to kill you.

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
| Pause | `P` or `Esc` |
| Sound on or off | `M` |

Every key can be changed under Controls in the menu. On a touch screen there is a
thumb stick and four buttons: enough to try the game, but it is designed for
keyboard and mouse.

Put down every enemy in the keep to win. Clearing a room gives back some health.

- **Parry.** Raise the shield just before a blow lands, when the rim of the warning
  arc turns pale. It costs no stamina and leaves the attacker reeling.
- **Heavy blow.** Slow, but it goes through the front of armour.
- **Roll.** Nothing touches you in the middle of it.
- **Flasks.** Three, on the middle difficulty. A hit while drinking stops you.

What you will meet:

- **Skeleton**: slow and brittle, dangerous in numbers.
- **Bandit**: quick, circles you, darts in and out.
- **Crossbowman**: keeps his distance. Pillars and shields stop his bolts, and a
  parry sends them back.
- **Armored knight**: very hard to hurt from the front, unless with a heavy blow.
- **The Warlord of Satis**: waits in the Great Hall. No shield stops his slam. His
  charge is worst for him if there is a wall behind you.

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
    ai.ts         enemy behaviour (rush, skirmish, heavy, archer, boss)
    collision.ts  walls and furniture
    nav.ts        path finding
    input.ts      checks every input before the rules see it
    data/         classes, enemies and difficulty levels
    dungeon/      map format, a small map builder, and the keep itself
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
model it in `tools/art/characters.py`, then add its sheet to
`client/render/frames.ts` and `BootScene.ts`.

**A new enemy or a boss.** Add an entry to `sim/data/enemies.ts` and place it in a
room. A foe can have several attacks (`moves`), shaped as an arc, a slam or a charge.
One that chooses between them wants its own `style` in `sim/ai.ts`; see the warlord.

**More rooms.** `sim/dungeon/keep.ts` builds the map with a handful of calls
(`room`, `carve`, `prop`, `torch`, `enemy`). A generator would make the same calls.

**Equipment.** Attack and defence numbers are read from the class entry. Equipment
would be modifiers applied over it.

## Rebuilding the art

The rendered images are already in `public/assets`, so this is only needed if a
model changes. It needs Python 3.11 or newer with `bpy` (Blender as a module),
`numpy` and `Pillow`.

```bash
cd tools/art
python3 render_environment.py
python3 render_characters.py   # every character; slow on a CPU
python3 pack.py
```

## Not in this version

Online play, saving a game in progress, other classes, loot and equipment, and
generated dungeons.

## Credits

[Phaser](https://phaser.io) (MIT licence) and the Cinzel typeface (SIL Open Font Licence).
All figures, props and textures are generated by the scripts in `tools/art`.
