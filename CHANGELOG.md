# Changelog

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
