# Heroes (branch campaign/heroes; no push, main untouched)

## Design
- `profile.characters` stays; each entry is a hero. Old per-class records are heroes whose key is their class id (`id ?? classId`), so nothing is converted or lost.
- New heroes have `id` `h…`, name, look, arms. Max 5. Class permanent. Coins/unlocks account-wide.
- Host: browser may make/rename/dress heroes; XP and skills stay the host's. Removal only by `dismiss`.
- Backups once: localStorage `realms-of-satis-progress-before-heroes`, `saves/accounts-before-heroes.json`.

## Done
- Data, migration, save codes (old ones load), host merge; tests/heroes.test.ts + room test
- Hero slots, creator, permanent class, character screen, retire (two presses)
- 819 tests and build green
- Chrome: old-save migration, create, character screen, retire, solo run start; hosted sign-in + create + character screen

## Not done / next
- Pending human approval of model studies and campaign balance playtesting. No gear work.
- Appearance shown as swatches/labels only; hero models come separately
- 29 Dec evening: work from cafb962. Approval-only Blender samples in Downloads/Satis-Hero-Samples, never ship. Skill contract: Downloads/Satis-Heroes-Pitch.html TREES, needs = zero-based tier, one choice each, free camp refund, keep legacy IDs readable. Verify hosted XP after integration. Gear/armor deferred.
- A 1.16.0 build reading a new save would merge same-class heroes (use the backup)

## Evening checkpoint
- Downloads/Satis-Hero-Samples: five Blender scenes, five studio and five comparison PNGs verified. Approval only. No game assets changed.
- 120 choices, 15 paths, 30 capstones (see CAPSTONE_NOTES.md), tier validation, free refunds, old-code compatibility and camp UI done. Conflicting or obsolete ranks are dropped; spend remaining points under the new cap.
- Final dist index-BbWUzkmj.js: build green, 967 tests passed, 500-game stress passed. Chrome desktop and Pixel 7 emulation checked camp interactions. Chrome solo and hosted: two Knights, Briar earned 5 XP on first room entry while Alder stayed at 0; persisted through reload and fresh hosted sign-in. Scratch hero-browser/run.mjs, evidence qa-J7QIJp. Fixed clipped weapon labels and missing numeric XP bar values, rechecked both modes. Champion summon now renders at its simulation scale. Not a full campaign clear.

## Commands
npm test ; npm run build ; npx vite preview --port 5199 --bypass-lock ; PORT=8123 npx tsx server/host.ts (writes saves/)
