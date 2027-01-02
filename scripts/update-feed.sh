#!/usr/bin/env bash
# Signs a version's downloads and prints latest.json, the list that installed copies read.
#
# Usage: scripts/update-feed.sh <folder> <version> <base URL>
#
# The key comes from TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD. Each
# signature also covers the version, so an old download cannot be passed off as a new one. Every
# download has to be there. The first three changes of the version go in as plain lines, which the
# app shows when it offers the update.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
if [ $# -ne 3 ]; then
  echo 'Usage: scripts/update-feed.sh <folder> <version> <base URL>' >&2
  exit 2
fi
folder=$1 version=$2 base=$3
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
  echo 'update-feed.sh: TAURI_SIGNING_PRIVATE_KEY is empty' >&2
  exit 1
fi

platforms='{}'
# add <file> <platform>...
add() {
  local file=$1 signature platform
  shift
  if [ ! -f "$folder/$file" ]; then
    echo "update-feed.sh: $file is missing" >&2
    exit 1
  fi
  "$root/node_modules/.bin/tauri" signer sign --app-version "$version" "$folder/$file" >/dev/null
  signature=$(tr -d '\r\n' <"$folder/$file.sig")
  rm "$folder/$file.sig"
  for platform in "$@"; do
    platforms=$(jq -c --arg platform "$platform" --arg url "$base/$file" --arg signature "$signature" \
      '.[$platform] = { url: $url, signature: $signature }' <<<"$platforms")
  done
}
add "markyn-$version-macos.app.tar.gz" darwin-aarch64 darwin-x86_64
add "markyn-$version-windows-x86_64-setup.exe" windows-x86_64
add "markyn-$version-linux-x86_64.AppImage" linux-x86_64
add "markyn-$version-linux-aarch64.AppImage" linux-aarch64

# Without the Markdown, and without who did it and where.
notes=$("$root/scripts/release-notes.sh" "$version" | awk '
  /^## Install/ { over = 1 }
  /^- / && !over && count < 3 { count++; sub(/^- /, ""); print }' | sed -E \
  -e 's/\[([^]]*)\]\([^)]*\)/\1/g' -e 's/\*\*|`//g')

# A Mac with an older system is not offered a version it cannot open.
macos=$(jq -er .bundle.macOS.minimumSystemVersion "$root/src-tauri/tauri.conf.json")

jq -n --arg version "$version" --arg notes "$notes" --arg macos "$macos" --argjson platforms "$platforms" \
  '{ version: $version, notes: $notes, pub_date: (now | strftime("%Y-%m-%dT%H:%M:%SZ")), minimumMacos: $macos, platforms: $platforms }'
