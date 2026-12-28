#!/bin/sh
# Assets ship in public/. Rebuild only when changing the C++ geometry or data.
set -eu
mkdir -p .work/atlas public/atlas
build_atlas() {
  "${CXX:-c++}" -std=c++17 -O3 -ffast-math -Wall -Wextra -I/opt/homebrew/include -L/opt/homebrew/lib "scripts/$1.cpp" -lpng -o ".work/$1"
  ".work/$1"
  case "$1" in
    landscape) set -- normal material horizon mirror crests ;;
    atmosphere) set -- clouds turbulence ;;
    waves) set -- waves ;;
    shore) set -- shore ;;
  esac
  encode_maps atlas "$@"
}
encode_maps() {
  setname="$1"
  shift
  for map in "$@"; do
    if [ "$map" = material ]; then
      # Albedo is photographic color. Alpha carries exact material indices.
      cwebp -quiet -sharp_yuv -m 4 -q 91 -alpha_q 100 ".work/$setname/$map.png" -o ".work/$setname/$map.webp"
    else
      cwebp -quiet -lossless -exact -m 4 -q 61 ".work/$setname/$map.png" -o ".work/$setname/$map.webp"
    fi
    mv ".work/$setname/$map.webp" "public/$setname/$map.webp"
  done
}
case "${1:-all}" in
  landscape|atmosphere|waves) build_atlas "$1" ;;
  all) build_atlas landscape; build_atlas atmosphere; build_atlas waves; build_atlas shore ;;
  shore) build_atlas shore; exit 0 ;;
  first) ;;
  *) echo 'Expected landscape, atmosphere, waves, shore, first, or all.' >&2; exit 1 ;;
esac

mkdir -p .work/first public/first
"${CXX:-c++}" -std=c++17 -O3 -Wall -Wextra -I/opt/homebrew/include -L/opt/homebrew/lib scripts/first.cpp -lpng -lwebp -o .work/small
.work/small
encode_maps first normal material horizon mirror clouds turbulence waves
