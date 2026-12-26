#!/usr/bin/env bash
# Makes the icon files in src-tauri/icons. The app's come from docs/assets/icon.svg, and from
# icon-small.svg there for 32 pixels and less. The one the Finder shows for Markdown files comes
# from document.svg and document-small.svg. Run it after changing a drawing. Needs macOS, librsvg (rsvg-convert) and ImageMagick.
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

mkdir "$work/document.iconset"
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    pixels=$((size * scale)) source=$out/document.svg name=icon_${size}x${size}
    if [ "$pixels" -le 32 ]; then source=$out/document-small.svg; fi
    if [ "$scale" = 2 ]; then name+=@2x; fi
    rsvg-convert --width "$pixels" --height "$pixels" "$source" --output "$work/document.iconset/$name.png"
  done
done
iconutil --convert icns --output "$out/document.icns" "$work/document.iconset"

# Windows draws icons to the edge, without the margin macOS leaves around the tile.
frames=()
for size in 16 24 32 48 64 256; do
  full=$(((size * 1024 + 412) / 824))
  draw "$full" "$work/full.png"
  magick "$work/full.png" -gravity center -background none -extent "${size}x${size}" "$work/$size.png"
  frames+=("$work/$size.png")
done
magick "${frames[@]}" "$out/icon.ico"
