# Changelog

## 1.5.0 (2026-12-25)

- Every game has its own dungeon. Dutches Dungeon is put together anew each time, at three
  times the size: seventeen larger rooms, round, crossed, L-shaped, ringed or long, with the road at one
  end and the captain's hall at the other. A game takes about three times as long.
- The view is a little further out.
- Three of the rooms, and the captain's hall, drop their gates behind you. They lift when
  everyone inside is dead, and the second half of them come when the first are nearly done for.
- Foes no longer all walk at you. Skeletons get round you and leap at whoever backs away.
  Bandits throw hatchets, and run to their friends when hurt. Armoured knights keep to their post and
  charge if they are shot at. The drowned follow you under the water and go back to it.
  Crossbowmen keep moving. Some patrol, some have not noticed you yet, and most stay in their own room.
- Reasons to look into every room, though you do not have to: there is something in each, and
  each one found improves what the captain leaves. Finding all of them is always worth a legendary.
- A map of what you have seen, on `M` or `G`, or by tapping the corner of the screen. Sound on
  or off has moved to `N`.
- Only what is near the screen is drawn, so the larger level runs as smoothly as the old one.
- Fixed: on phones, the captain's health and the names of rooms were written across other things.

## 1.4.1 (2026-12-25)

- Fixed: for a while after an update, someone who had played before could get old pictures
  with the new game, such as stretched portraits on the title screen. Every picture now
  gets a new name when it changes.

## 1.4.0 (2026-12-25)

- Loadouts. Each class chooses one of three weapons and one of three things for the other
  hand on the title screen: shields for the knight and the paladin, a focus for the mage,
  a quiver for the archer.
- Weight. Heavier things make you walk and dodge slower, spend more stamina and get it
  back later. Lighter things do the opposite.
- Foes sometimes leave a weapon or an offhand where they fall. Its stats, its weight and
  its name are rolled for it alone, and it is common, uncommon, rare or legendary.
  Everything above common has something special about it.
- An inventory, on `I` or `B`: twelve places, each thing set against what is in your
  hands, to equip or to drop.
- What you equip is what you see: every weapon, shield, focus and quiver is drawn on your
  character in every move, on the title screen and in the inventory.
- Fixed: anyone walking through water lost slivers of their picture at the edges.
- The way into the dungeon is one large button at the foot of the title screen. The sound
  sliders have moved to the controls page.

## 1.3.0 (2026-12-25)

- Three new classes, chosen on the title screen: the paladin (mace, shield, and a
  prayer that heals everyone near and raises the fallen), the mage (embers, a ball of
  fire, a ring of cold, and a step in place of a roll) and the archer (a longbow, a full
  draw that goes through armour and through whoever stands behind it, and a kick).
- Nine scrolls and notes around Dutches Dungeon, with its story and some advice. What
  you have read can be read again from the pause menu.
- Each class has its own controls help and touch buttons, sounds and art.

## 1.2.0 (2026-12-25)

- The first of five levels: Dutches Dungeon, a keep the sea has got into.
- A locked captain's hall. Its key is in three pieces, in chests that move from
  game to game and will not open while the room is guarded.
- Treasure chests offer a choice of three boons that last until the run ends.
- Mimics, spike floors, swinging blades, water that slows you, and a secret room.
- Drowned sailors, who wait under the water.
- The Flying Dutchman: a cutlass, an anchor on a chain, a vanishing act, and at half
  health the guns of his ship. He takes the place of the Warlord.
- Music: three tracks that follow the fight, with their own volume.
- One more control, to open things: `E` or `F`, or a button on a touch screen.

## 1.1.0 (2026-12-24)

- Parry: a well-timed shield costs no stamina and staggers the attacker.
- Dodge roll.
- Heavy blow: hold the attack, then let go. It goes through armour.
- Healing flasks.
- The Warlord of Satis, a boss with three attacks, holds the Great Hall.
- Crossbowmen, whose bolts can be blocked, dodged or parried back at them.
- Three difficulty levels: Squire, Knight and Lord.
- Sound, all of it synthesised by the game itself.
- The map shows only the places you have been.
- A menu, with keys and mouse buttons you can change. Choices are remembered.

## 1.0.0 (2026-12-24)

The first full release of Realms of Satis, a single-player dungeon crawl through
the keep in the pine wood.

### The game
- One playable class, the knight, with sword and shield.
- Eight connected areas and 22 enemies: skeletons, bandits and armored knights.
- Torchlight, health and stamina, enemy health bars and a map.
- Keyboard and mouse, with basic touch controls.

### Changed since the prototype
- Renamed from Realmfall to Realms of Satis.
- The simulation now checks all input. Malformed input could corrupt a game, which
  would have mattered as soon as it came from other people's machines.
- A dropped download is retried. Before, one lost image left a character invisible.
  If it keeps failing, the game says so and offers to try again.
- A quick left click while the shield is raised always strikes.
- Areas with no enemies no longer show as dangerous on the map.
- New stress tests, run on every push: erratic play, players joining and leaving,
  saves and reloads, hostile input, and a check that game logic and drawing stay
  apart.
