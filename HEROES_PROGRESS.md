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
- Not checked in Chrome: a hosted run with heroes, XP landing on a hero after a real run (both covered by tests only for host; solo by unit test)
- Appearance shown as swatches/labels only; hero models come separately
- 29 Dec evening: work from cafb962. Approval-only Blender samples in Downloads/Satis-Hero-Samples, never ship. Skill contract: Downloads/Satis-Heroes-Pitch.html TREES, needs = zero-based tier, one choice each, free camp refund, keep legacy IDs readable. Verify hosted XP after integration. Gear/armor deferred.
- A 1.16.0 build reading a new save would merge same-class heroes (use the backup)

## Evening checkpoint
- Downloads/Satis-Hero-Samples: five Blender scenes, five studio and five comparison PNGs verified. Approval only. No game assets changed.
- All 120 skill entries, ordered picks and old-code compatibility implemented. Next: capstone behavior, camp UI, browser run, full checks. Scratch hero-browser has playwright-core (Chrome channel).

## Commands
npm test ; npm run build ; npx vite preview --port 5199 --bypass-lock ; PORT=8123 npx tsx server/host.ts (writes saves/)
