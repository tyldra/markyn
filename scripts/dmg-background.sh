#!/usr/bin/env bash
# Draws what stands behind the icons in the disk image, at both screen densities, into
# src-tauri/dmg/background.tiff. Run it after a change to background.html. Needs macOS and Chrome.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
chrome=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-dmg.XXXXXX")
trap 'rm -rf "$work"' EXIT
for scale in 1 2; do
  "$chrome" --headless=new --user-data-dir="$work/chrome" --allow-file-access-from-files --hide-scrollbars \
    --force-device-scale-factor="$scale" --window-size=1600,1000 --screenshot="$work/$scale.png" \
    "file://$root/src-tauri/dmg/background.html" 2>/dev/null
  sips -s dpiWidth $((72 * scale)) -s dpiHeight $((72 * scale)) -s format tiff \
    -s formatOptions lzw "$work/$scale.png" --out "$work/$scale.tiff" >/dev/null
done
tiffutil -cathidpicheck "$work/1.tiff" "$work/2.tiff" -out "$root/src-tauri/dmg/background.tiff" >/dev/null 2>&1
