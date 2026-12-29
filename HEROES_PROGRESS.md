# Heroes (branch campaign/heroes; no push, main untouched)

## Design
- `profile.characters` stays; each entry is a hero. Old per-class records are heroes whose key is their class id (`id ?? classId`), so nothing is converted or lost.
- New heroes have `id` `h…`, name, look, arms. Max 5. Class permanent. Coins/unlocks account-wide.

## Done

## Not done / next
1. data + migration (tests/heroes.test.ts)
2. hero slots + creator
3. character screen
4. tests, build, Chrome check

## Commands
npm test ; npm run build ; npx vite --port 5199
