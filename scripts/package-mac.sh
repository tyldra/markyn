#!/usr/bin/env bash
# Signs the Mac app and makes its two downloads: the disk image, and the archive that updates it.
#
# Usage: scripts/package-mac.sh <app.tar.gz> <folder> [identity] [keychain]
#
# The identity is a certificate's SHA-1. Without one the app is signed ad hoc.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
if [ $# -lt 2 ]; then
  echo 'Usage: scripts/package-mac.sh <app.tar.gz> <folder> [identity] [keychain]' >&2
  exit 2
fi
archive=$1 out=$2 identity=${3:--} keychain=${4:-}
name=$(basename "$archive" .app.tar.gz)
mkdir -p "$out"
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-package.XXXXXX")
trap 'rm -rf "$work"' EXIT

mkdir "$work/image"
tar -xzf "$archive" -C "$work/image"
app="$work/image/Markyn.app"
# What is inside first, as the app's signature covers it.
codesign --force --sign "$identity" ${keychain:+--keychain "$keychain"} \
  --entitlements "$root/src-tauri/quicklook/Preview.entitlements" "$app/Contents/PlugIns/MarkynPreview.appex"
codesign --force --sign "$identity" ${keychain:+--keychain "$keychain"} "$app"
codesign --verify --strict --deep "$app"
if [ "$identity" != - ]; then
  for code in "$app/Contents/PlugIns/MarkynPreview.appex" "$app"; do
    codesign --verify --strict -R="certificate leaf = H\"$identity\"" "$code"
  done
fi
COPYFILE_DISABLE=1 tar -czf "$out/$name.app.tar.gz" -C "$work/image" Markyn.app

python3 -m venv "$work/python"
"$work/python/bin/pip" install --quiet --disable-pip-version-check --require-hashes --only-binary :all: \
  --requirement "$root/src-tauri/dmg/requirements.txt"
# The system's own scan of a new volume sometimes keeps it busy.
for attempt in 1 2 3; do
  rm -f "$out/$name.dmg"
  if "$work/python/bin/dmgbuild" --settings "$root/src-tauri/dmg/settings.py" -D app="$app" \
    -D background="$root/src-tauri/dmg/background.tiff" Markyn "$out/$name.dmg" >/dev/null; then
    break
  fi
  [ "$attempt" -lt 3 ] || exit 1
  sleep 5
done
hdiutil verify -quiet "$out/$name.dmg"
