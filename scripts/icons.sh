#!/usr/bin/env bash
# Makes the app's icon files in src-tauri/icons from two drawings: docs/assets/icon.svg, and
# src-tauri/icons/icon-small.svg with a larger mark for 32 pixels and less. Run it after changing
# either. Needs macOS, librsvg (rsvg-convert) and ImageMagick.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

out=src-tauri/icons
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# draw <pixels> <file>
draw() {
  local source=docs/assets/icon.svg
  if [ "$1" -le 32 ]; then source=$out/icon-small.svg; fi
  rsvg-convert --width "$1" --height "$1" "$source" --output "$2"
}

draw 32 "$out/32x32.png"
draw 128 "$out/128x128.png"
draw 256 "$out/128x128@2x.png"
draw 512 "$out/icon.png"

mkdir "$work/icon.iconset"
for size in 16 32 128 256 512; do
  draw "$size" "$work/icon.iconset/icon_${size}x${size}.png"
  draw $((size * 2)) "$work/icon.iconset/icon_${size}x${size}@2x.png"
done
iconutil --convert icns --output "$out/icon.icns" "$work/icon.iconset"

# Windows draws icons to the edge, without the margin macOS leaves around the tile.
frames=()
for size in 16 24 32 48 64 256; do
  full=$(((size * 1024 + 412) / 824))
  draw "$full" "$work/full.png"
  magick "$work/full.png" -gravity center -background none -extent "${size}x${size}" "$work/$size.png"
  frames+=("$work/$size.png")
done
magick "${frames[@]}" "$out/icon.ico"
