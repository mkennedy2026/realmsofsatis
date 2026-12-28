#!/bin/sh
# Starts the game for a party. Keep this window open while you play.
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm ci || exit 1
npm run host
