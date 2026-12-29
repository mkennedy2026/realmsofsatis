# Black Foundry art: progress and handoff

Goal: every Depths model in the approved realistic style (C:/Users/sense/Downloads/Depths-Model-Samples.png), baked, rigged, animated and in the game.
Branch campaign/dongs-depths, everything uncommitted: preserve it, do not commit or publish. src/client/audio/ and public/assets/audio/ belong to someone else.

## State

| Asset | State |
| --- | --- |
| Furnace Guard | DONE: in game |
| Forgotten Miner | DONE: existing bake integrated; intro, pick, drill, crash, tunnel and emergence. 27 rig/figure/signal checks passed; Chrome seed 42 idle, drill and reveal inspected. |
| Claw / crusher | DONE: baked and rigged jaw, chain, ram, grating and pier. Both axes tested; seed 42 machine 4 inspected at ticks 8/54 relative to cycle. Chains scale along travel, not individual link physics. |
| King Dong | DONE: crown, blue steel and gilt harness, reliquary, fault blade and mantle; kneel/salute, sweep, pound, rift, summons, roar, molten and quenched. Chrome seed 42 intro and impact inspected; rig reach and title clearance passed. |
| Deep Miner | DONE: independent 14,866-triangle powder crew variant, two arms and charge release. Chrome windup and release inspected. |
| Stone Sentinel | DONE: carved basalt, bronze and geode, two-fist slam; both contact heights tested, seed 42 idle and impact inspected. |
| Magma Hound | DONE: 12,192 triangles; idle, running stride, jaw, tail and pounce; inspected idle and mid-pounce in Chrome. |
| Crystal Crawler | DONE: 15,120 triangles; six articulated legs, flaring mineral growth and burrowing; idle and windup inspected in Chrome. |
| Ore cart | DONE: baked riveted tub, bearings, ore, four rolling wheels and instanced rails. Inspected moving and parked in Chrome, seed 42 machine 0 (X axis), cycle ticks 126 and 180, 1100×700. |
| Steam vent | DONE: baked grates and poppets, in game. Chrome seed 42 machine 6, cycle ticks 40 (warn), 90 (active), 150 (safe). Active jets read more as pale beams than billowing steam. |
| Lava flow | DONE: baked sluice and moving melt shader (depthsMelt.ts). Chrome seed 42 machine 10, ticks 40 (warn), 100 and 200 (active), 300 (safe). |
| Depths spikes | DONE: `spikeworks` bake (parts plate, spikes) for passage traps and puzzle floors, Depths only; gold floor mark in warning. Passage traps seen in Chrome (seed 42, ticks 30/135/170 under an arch with TRAP=0; 135/170 open with TRAP=3). Puzzle floors: unit test only, not seen in Chrome. |

Last check (29 Dec): `npx --no-install tsc --noEmit` clean, 12 art test files 160/160. No full build or playtest. Capture modes `spikes<tick>` take env `TRAP=n`, `SEED=n`.

## JuniorVisual handoff — stopped at ore cart

All seven enemies and all machinery use baked assets. No full build or playtest was run; a full build is required before playtest. The screenshots are controlled WorldView checks, not a campaign run.

- Cart source: `tools/art/depths/machines.py` and `bake_depths.py`. Bake from repo root in Git Bash: `(cd tools/art/depths && unset PYTHONPATH && C:/Users/sense/AppData/Local/hermes/cache/scratch/depths-art/bpyenv/Scripts/python.exe bake_depths.py orecart)`. Output: `public/assets/orecart.json` and `_c`, `_n`, `_r` WebPs. Tub 8,212 triangles, wheel 1,536 reused four times, rail segment 752.
- Final checks passed: `npx --no-install tsc --noEmit`, `git diff --check -- src/client/world`, and `npx --no-install vitest run tests/{claw,depthsFixtures,depthsSignals,foundryRig,depthsFigures,depthsArt,depthsMachinery,minerboss,gait,bossIntro,depthsFoes,kingdong}.test.ts --reporter=dot` (154/154 across 12 files). Cart checks include both travel axes, return, stops, wheel rotation, warnings, culling and disposal.
- Repeat captures with Vite on `127.0.0.1:4190` (`npm run dev -- --host 127.0.0.1 --port 4190 --strictPort`): `(cd C:/Users/sense/AppData/Local/hermes/cache/scratch && NODE_PATH=C:/Users/sense/AppData/Local/hermes/cache/scratch/depthcapture/node_modules node C:/Users/sense/Projects/realmsofsatis/tools/art/depths/capture.cjs orecart126 orecart180)`. Scratch outputs: `baked-orecart126.png`, `baked-orecart180.png`.

## King Dong — backwards gauntlets fixed

- Reproduced in Chrome with the real `WorldView`/`Simulation` (Depths seed 42: idle, salute, pound; standard and close cameras) and in the standalone studio. Rendering the original asset in the studio reproduced the old 2400 × 2400 PNG byte-for-byte. The Knight is a wrist/grip control but its gauntlets are symmetric. Furnace Guard shares the same reversed gauntlet binding; its rig and maul grip are useful controls, but it is not an anatomical reference. Left the Guard unchanged.
- Cause: the original fist sculpt is a left hand (+X toward the fingers, +Z toward the thumb, +Y toward the dorsal plate), but King inherited the Guard's binding of that sculpt to `fistR` and its mirror to `fistL`. The decoded mesh showed this before posing; fist origins matched the corresponding hand origins and both bases had determinant +1 across all captured poses. This is a bone-local mesh binding error, not a pose, transform, or studio-decoding error.
- Fix: `tools/art/depths/king.py` requests `mirror_fist='R'` in `guard.py` so subsequent King bakes bind the correct handed meshes. In `public/assets/kingdong.json`, exchanged only the `fistR` / `fistL` rigid skin indices in `body` and `low` (1,104 bytes). All other packed bytes and metadata, including rig, clips, geometry and UVs, are identical. No rebake of the texture atlas was needed. The King sculpt source changed concurrently; the hand binding was reapplied to the updated `arms_` call without reverting any sculpt edits. A Blender source probe then measured the expected left/right dorsal signs (+0.02142 / −0.02142). The captures and PNG show the existing public asset with only its hands corrected, not a bake of the concurrent sculpt.
- Strict TDD: `npx --no-install vitest run tests/foundryRig.test.ts -t 'anatomical hand'` went RED on both original meshes (signed right dorsal offset −0.0230 body and −0.0167 low; expected >0.01), then GREEN 2/2. King/Foundry rig, figure, art, gait, intro and foe checks passed 121/121 across 8 files. `npm test -- --reporter=dot` passed 744/744 across 53 files; `npx --no-install tsc --noEmit` and `git diff --check` passed.
- Chrome before/after captures: `C:/Users/sense/AppData/Local/hermes/cache/scratch/king-hands-{before,after}/baked-king{dong,rise,pound}[.close].png`; these are controlled encounter frames, not a campaign playthrough. Hand frame diagnostics were identical before/after. Replaced and verified only `C:/Users/sense/Downloads/Depths-Model-Previews/04-King-Dong.png`; the other nine previews and the existing contact sheet are hash-identical. No audio edits.

## How it works

- tools/art/depths/forge.py: sculpting kit and materials. guard.py, miner.py, claw.py...: the sculpts. moves.py: all poses. finish.py: sculpt to game mesh and pictures. bake_depths.py: one function for each asset, budgets and cloths.
- Python with Blender: C:/Users/sense/AppData/Local/hermes/cache/scratch/depths-art/bpyenv/Scripts/python.exe (needs bpy 5.3, scipy, scikit-image, pillow, xatlas; scratch is pruned when idle, then: `uv venv --python 3.13` and `uv pip install bpy scipy scikit-image pillow xatlas`). Unset PYTHONPATH.
- `cd tools/art/depths && python bake_depths.py furnaceguard` (110 s), `... grade` regrades the pictures from the last bake in seconds, `... mesh` leaves the pictures alone. `python reach.py furnaceguard` lists two-handed poses the left arm cannot reach.
- Client: rig.ts has the extra bones fistL/fistR (closed hands laid to the haft), door and drill, and the `apron` cloth. figure.ts: SWING/TRICK say how many poses each blow has, `stoke` runs the fire. view.ts `hearth` throws its light.
- Machinery: `level.ts` and `view.ts` lazy-load sheets for `DepthsMachines.sheet` in `src/client/world/depthsMachines.ts`. The cart uses `cartAt` for translation and derives wheel rotation from displacement to avoid drift. See `tests/depthsFixtures.test.ts`.

## Learnt

- The rim light (`aura`) fires on every normal-mapped dent and draws white wire: keep it near zero for beaten iron.
- The game's film bleaches a bright red to salmon: glow wants green in it and about half the strength of the render.
- Blender's smart_project gave nearly every triangle its own corner; xatlas halves the vertices.