#!/usr/bin/env bash
# Builds what people download, for the system it runs on, into a folder:
#
#   macOS     markyn-<version>-macos.app.tar.gz     Apple silicon and Intel, signed ad hoc.
#                                                   scripts/package-mac.sh signs it and makes
#                                                   the disk image
#   Windows   markyn-<version>-windows-x86_64-setup.exe
#   Linux     markyn-<version>-linux-<arch>.AppImage, .deb and .rpm
#
# Usage: scripts/package.sh <folder> [--old <folder>]
#
# --old also builds version 0.0.1 into the second folder, with a throwaway signing key. It updates
# itself without being asked, to whatever http://127.0.0.1:8377/latest.json lists, which is how
# scripts/e2e-test.sh checks updates.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
usage() { echo 'Usage: scripts/package.sh <folder> [--old <folder>]' >&2; exit 2; }
[ $# -eq 1 ] || { [ $# -eq 3 ] && [ "$2" = --old ]; } || usage
mkdir -p "$1"
out=$(cd "$1" && pwd)

# build <folder> <version> [tauri build argument...]
build() {
  local to=$1 version=$2 bundles arch
  shift 2
  case $(uname -s) in
    Darwin)
      bundles=src-tauri/target/universal-apple-darwin/release/bundle
      rm -rf "$bundles"
      ./node_modules/.bin/tauri build --ci --target universal-apple-darwin --bundles app "$@" >&2
      scripts/quicklook.sh arm64 x86_64
      mkdir -p "$bundles/macos/Markyn.app/Contents/PlugIns"
      ditto src-tauri/target/quicklook/MarkynPreview.appex "$bundles/macos/Markyn.app/Contents/PlugIns/MarkynPreview.appex"
      codesign --force --sign - "$bundles/macos/Markyn.app"
      # Without the extra files that hold a Mac's own attributes.
      COPYFILE_DISABLE=1 tar -czf "$to/markyn-$version-macos.app.tar.gz" -C "$bundles/macos" Markyn.app
      ;;
    Linux)
      bundles=src-tauri/target/release/bundle
      rm -rf "$bundles"
      ./node_modules/.bin/tauri build --ci --bundles deb,rpm,appimage "$@" >&2
      arch=$(uname -m)
      cp "$bundles"/appimage/*.AppImage "$to/markyn-$version-linux-$arch.AppImage"
      cp "$bundles"/deb/*.deb "$to/markyn-$version-linux-$arch.deb"
      cp "$bundles"/rpm/*.rpm "$to/markyn-$version-linux-$arch.rpm"
      scripts/rpm-vendor.sh "$to/markyn-$version-linux-$arch.rpm" >&2
      ;;
    MINGW* | MSYS*)
      bundles=src-tauri/target/release/bundle
      rm -rf "$bundles"
      ./node_modules/.bin/tauri build --ci --bundles nsis "$@" >&2
      cp "$bundles"/nsis/*-setup.exe "$to/markyn-$version-windows-x86_64-setup.exe"
      ;;
    *) echo "package.sh: nothing to build on $(uname -s)" >&2; exit 1 ;;
  esac
}

build "$out" "$(scripts/version.sh)"

if [ $# -eq 3 ]; then
  mkdir -p "$3"
  old=$(cd "$3" && pwd)
  ./node_modules/.bin/tauri signer generate --ci --password '' --force --write-keys "$old/test.key" >/dev/null
  jq -n --arg key "$(cat "$old/test.key.pub")" '{
    version: "0.0.1",
    plugins: { updater: {
      pubkey: $key,
      endpoints: ["http://127.0.0.1:8377/latest.json"],
      dangerousInsecureTransportProtocol: true
    } }
  }' >"$old/config.json"
  MARKYN_UPDATE_TEST=1 build "$old" 0.0.1 --config "$old/config.json"
fi
ls -l "$out" >&2
