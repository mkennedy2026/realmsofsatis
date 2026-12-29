# Audio progress: recorded sounds in the game

Updated Tuesday 29 December 2026 after Chrome QA. Nothing is committed or published. Branch `campaign/dongs-depths`.

**Chrome passed in development, production preview and the local multiplayer host, including blocked-file fallback.** The audio tests, typecheck and build passed. I cannot hear the game: these measurements do not replace the user's listening approval of the in-game mix. No audio defect was reproduced, so this QA pass changed no code, picks or audio files.

## Brief, as given

- Use exactly these picks, with all their takes: 1A 2B 3A 4C 5A 6B 7A 8B 9A 10A 11B 12A 13A 14A 15A 16B 17A 18A 19A 20A 21A 22A 23B 24A 25B 26A. The user skipped 5; the lead chose 5A.
- Sword swings and walking sounds stay exactly as they are.
- No cartoon synth bone sounds left. Extend the direction to the families not sampled (holy, dark, thunder, mimic/wood, charge ups, slams, pickups, UI).
- `chargeReady` behaviour stays: local player only, once per hold.
- Compressed files, lazy/preload, synth fallback, working in dev, built preview and the hosted server. `server/host.ts` may change for MIME types only.
- CC0 sources only, credits in the repo. No automated requests to BigSoundBank or OpenGameArt.
- No commits, publishing or skill edits. Another agent owns `tools/art/`, `src/client/world/` and the model files in `public/assets`.
- Final report: which cues changed, which stay synth, sizes, and that the agent cannot hear.

## Done

- **Assets:** `public/assets/audio/` has 320 MP3s: 318 takes in 114 sets, plus 2 room reverbs. 5.38 MB, about 420 seconds. `CREDITS.md` there lists licence and source for every set (137 recordings, 39 from USC, whose CC0 title is weaker).
- **Picks:** all 26 re-rendered from `design.py` and matched the approved dry masters exactly. The game plays the dry versions through the same computed rooms used at the audition. The click ships with its room baked in.
- **Mapping:** `src/client/audio/bank.ts` (generated, do not edit by hand) covers 137 cues.
- **Loader:** `src/client/audio/samples.ts` fetches 6 at a time, retries twice, opens files when wanted. `sound.ts` uses the synth until a recording arrives, or for good if it fails.
- **Event changes in `sound.ts`:**
  - Boss entrance is the single cue `entrance` (23B, no bell).
  - New cues: `boneRise`, `boneStopped`, `alertBeast`, `hitStone`, `entrance`, each with a synth fallback in `synth.ts`.
  - Foes have a material table (`FOES`). Hound and miner now sound of flesh, crawler and sentinel of stone.
  - The bonecaller's summons uses `raiseDead` instead of the roar.
  - The forgotten miner and King Dong no longer get a second roar over their death.
- **Loudness:** each cue is matched to the synth sound it replaces, with bounds and trims in `pack.py` (`TRIM`, `mark`).
- **Build support:** `tools/stamp.ts` now goes into subfolders (it crashed on `audio/` before). `server/host.ts` has `.mp3: audio/mpeg`. `.gitignore` has `tools/audio/work/`.
- **Tests:** new `tests/samples.test.ts`; updated `tests/bossIntroSound.test.ts` (it expected a bell and a roar) and `tests/stamp.test.ts`.

## Still synthesised

- By request: `swing swingBack swingAxe swingHeavy swingBig mace kick roll step rush`, `stepStone stepWood stepEarth stepWater stepBone stepHeavy`, `gearKnight gearPaladin gearMage gearArcher`.
- `stepBone`, the skeleton's footstep, is the one synth bone sound left. It is a walking sound, so it was kept. The two instructions pull apart here.
- Music, and the wind, deep and fire loops.

## Chrome QA — 29 December 2026

Installed Google Chrome 159.0.8154.113 (headless, Playwright, Web Audio at 48 kHz). Fresh contexts, local servers. The host ran an identical copy of `server/host.ts` against the repo's rebuilt `dist/`, with disposable accounts in scratch. The browser joined an online session. No live saves were used.

| Environment | HTTP 200 `audio/mpeg` | Decoded | Recorded cues played | Synth cues with MP3s blocked | Click → last MP3 body | Click → first `chargeReady` decode |
|---|---:|---:|---:|---:|---:|---:|
| Vite dev | 320/320 | 320/320 | 137/137 | 137/137 | 2,066 ms | 499 ms |
| Vite preview | 320/320 | 320/320 | 137/137 | 137/137 | 2,068 ms | 485 ms |
| Multiplayer host | 320/320 | 320/320 | 137/137 | 137/137 | 2,822 ms | 496 ms |

- **Unlock and loading:** No context or MP3 request before the trusted “Controls and sound” click. The context ran; the initial click used synth while files arrived. Each run loaded 5,375,160 bytes. Before the cue sweep, 176 files including both rooms had decoded (53.19 MiB of PCM). Forcing all remaining takes through the game decoder brought this to 156.16 MiB, not a browser memory or normal-play estimate. Timings are single local runs, not internet or speaker latency.
- **Playback:** Called `realmsOfSatis.audio.play` for each mapping before forcing remaining decodes. Checked actual buffer source starts, matching files and rates, and `ended` events, not just the game's request counter. All 318 takes contained nonzero audio (420.13 s total). In a separate preview run, two sustained knight attacks each started one recorded `chargeReady` alongside `chargedSword`. The class tests also cover short holds and nonlocal actors.
- **Blocked:** Chrome DevTools blocked `*/audio/*.mp3` in a fresh context per server. Each had 956 blocked attempts (three per take, one per room), 320 expected loader warnings, zero decoded MP3s and all 137 matching synth buffers started and ended. An initial dev run reloaded mid-test; the completed blocked run used Vite with hot reload disabled.
- **Console:** No audio errors, unexpected request failures, uncaught exceptions or unhandled rejections in completed runs. Unrelated: `/favicon.ico` returned 404 and dev reported a Three.js shader warning about `f_look`.
- **Onset:** Compared all 318 Chrome-decoded takes with the source WAVs selected by `pack.masters` (wet click, dry otherwise). All frame counts matched. Mono cross-correlation over the first 250 ms, searching ±60 ms, peaked at **zero samples of lag for every take**. A separate 1 ms RMS threshold (−30 dB relative to the opening's loudest window) moved by ≤2 ms for 314/318, range −6 to +7 ms. `chargeReady` onsets were 1/0/1 ms vs 1/1/1 ms in the masters. No systematic MP3 padding delay.
- **Rooms:** Hall and vault loaded into unnormalised convolvers with unity output gain. MP3 impulse energy relative to the computed reference was −0.008 dB and −0.004 dB respectively. This does not assess perceived reverb balance.
- **Preservation and credits:** All 88 synth takes across the 20 retained cues matched the pre-existing `current/` reference WAVs byte-for-byte in PCM. No picks were rerendered. `public/assets/audio/CREDITS.md` covers all 114 sets and lists 137 recordings. Its bytes and all 320 MP3s matched their stamped copies in `dist/assets/audio/`.
- **Checks:** 35/35 tests in the five files below passed. `npx tsc --noEmit` and `npm run build` passed after a transient unrelated `foundry.ts` type error cleared; no world files edited. The full suite was not rerun here. The earlier handover reported 730/731 with a `tests/depthsRun.test.ts` timeout that passed in isolation.

## Commands

```bash
cd /c/Users/sense/Projects/realmsofsatis
npx tsc --noEmit
npx vitest run tests/samples.test.ts tests/audio.test.ts tests/bossIntroSound.test.ts tests/playtestCues.test.ts tests/stamp.test.ts
npm run dev
npm run build        # writes dist/
npm run preview      # serves dist/
npm run host         # builds, then serves on 8080
```

`vite build --outDir` needs a relative path; the stamper fails on an absolute one.

Remaking the sounds (only if a design changes):

```bash
export SATIS_SOUND_WORK=C:/Users/sense/AppData/Local/hermes/cache/scratch/sound-samples
PY=$SATIS_SOUND_WORK/venv/Scripts/python
npx tsx tools/audio/synth.ts            # synth sounds, for loudness matching
$PY tools/audio/render.py [set ...]     # designs in more.py
$PY tools/audio/pack.py                 # MP3s, bank.ts, CREDITS.md
```

`design.py` holds the approved picks and should be left alone. `more.py` holds the 88 further sets.

## Where things are

- Scratch work folder (above): recordings in `src/` (over 1.2 GB), approved masters in `out/`, new masters in `more/`, the Python venv. **Scratch entries idle for 24 hours are pruned.**
- `C:/Users/sense/Downloads/Satis-Sound-Game-masters.zip` (48 MB): new masters as FLAC, manifests, scripts.
- `C:/Users/sense/Downloads/Satis-Sound-Samples-masters.zip` (84 MB): the approved audition masters.
- `tools/audio/fetch.py` is the original downloader, copied unchanged. It works in the current folder, so run it from the work folder with `dc_list.json` and `usc_items.json` beside it. It also expects `src/usc` to exist, and only fetches USC files matching its short list or already there. `manifest.json` in the zip has the URL of every file.
- `playwright-core` is under scratch `depthcapture/node_modules`. Chrome is at `C:/Program Files/Google/Chrome/Application/chrome.exe`.

## Next

User listening check: run `npm run preview`, open the printed URL and click into the game. Check `chargeReady` against the weapon charge, the holy cues (bell and breath, no choir), stone hits, room tails and overall balance in combat. The sample choices stand; wait for listening feedback before changing the mix.
