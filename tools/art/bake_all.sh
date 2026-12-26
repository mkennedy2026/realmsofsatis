#!/bin/bash
# Turns every model into what the browser draws, two at a time. About forty minutes on four cores.
#   PYTHON=/path/to/python-with-bpy tools/art/bake_all.sh [name ...]
cd "$(dirname "$0")" || exit 1
export PYTHON="${PYTHON:-python3}"
one() {
  case $1 in
    flagstone | planks | earth) $PYTHON bake_rooms.py "$1" 2048 1536 ;;
    wall_cap) $PYTHON bake_rooms.py "$1" 1536 1024 ;;
    walls) $PYTHON bake_rooms.py walls 2048 ;;
    arms) $PYTHON bake_arms.py 2048 ;;
    hall | wild | ship | relics) $PYTHON bake_props.py "$1" 2048 ;;
    *) $PYTHON bake_figures.py "$1" 1024 ;;
  esac > "/tmp/bake_$1.log" 2>&1 && echo "$(date +%T) $1" || echo "$(date +%T) $1 FAILED, see /tmp/bake_$1.log"
}
export -f one
[ $# -gt 0 ] || set -- knight paladin mage archer skeleton bandit armored crossbow warlord bonecaller twin thief dutchman sailor trader smith sergeant hermit mimic flagstone planks earth wall_cap walls arms hall wild ship relics
printf '%s\n' "$@" | xargs -P "${JOBS:-2}" -I{} bash -c 'one {}'
