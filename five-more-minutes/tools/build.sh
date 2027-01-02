#!/bin/sh
# Rebuilds everything in public/ from scratch. Needs Blender, Chrome, cwebp and avifenc.
# The three hours take a while. CPU=5 keeps the render off the GPU and out of the way of the rest of the Mac.
set -eu
cd "$(dirname "$0")/.."
W=${1:-.work}; B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}; C=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
mkdir -p "$W/props"; W=$(cd "$W" && pwd)
node tools/props.mjs "$W/props"
"$C" --headless --screenshot="$W/ink.png" --window-size=1024,2304 --hide-scrollbars "file://$PWD/tools/ink.html"
"$C" --headless --screenshot="$W/paper.png" --window-size=2048,1024 --hide-scrollbars "file://$PWD/tools/paper.html"
"$C" --headless --screenshot="$W/cover.png" --window-size=4096,2048 --hide-scrollbars "file://$PWD/tools/cover.html"
"$C" --headless --screenshot="$W/wear.png" --window-size=1024,1024 --hide-scrollbars "file://$PWD/tools/wear.html"
"$B" -b --python tools/phone.py -- "$W"
for hour in day dusk night; do
  CPU=${CPU:-5} "$B" -b --python tools/room.py -- "$W" "$W/props" $hour geo,plate,hero,phone,bare,pano 1 64
  "$B" -b --python tools/encode.py -- "$W" $hour
  node tools/pack.mjs "$W" $hour
done
