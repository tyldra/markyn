#!/usr/bin/env bash
# Builds what people download, for the system it runs on, into a folder:
#
#   macOS     markyn-<version>-macos.app.tar.gz     Apple silicon and Intel, signed ad hoc.
#                                                   scripts/package-mac.sh signs it and makes
#                                                   the disk image
#   Windows   markyn-<version>-windows-x86_64-setup.exe
#   Linux     markyn-<version>-linux-<arch>.AppImage, .deb and .rpm
#
# Usage: scripts/package.sh [--old] <folder>
#
# --old builds version 0.0.1 instead, with a throwaway signing key. It updates itself without being
# asked, to whatever http://127.0.0.1:28377/latest.json lists, which is how scripts/e2e-test.sh
# checks updates.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
old=false
if [ "${1:-}" = --old ]; then old=true; shift; fi
[ $# -eq 1 ] || { echo 'Usage: scripts/package.sh [--old] <folder>' >&2; exit 2; }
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
      arch=$(uname -m)
      # Only an AppImage updates itself.
      if [ "$old" = true ]; then
        ./node_modules/.bin/tauri build --ci --bundles appimage "$@" >&2
        cp "$bundles"/appimage/*.AppImage "$to/markyn-$version-linux-$arch.AppImage"
        return
      fi
      ./node_modules/.bin/tauri build --ci --bundles deb,rpm,appimage "$@" >&2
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

if [ "$old" = false ]; then
  build "$out" "$(scripts/version.sh)"
else
  ./node_modules/.bin/tauri signer generate --ci --password '' --force --write-keys "$out/test.key" >/dev/null
  jq -n --arg key "$(cat "$out/test.key.pub")" '{
    version: "0.0.1",
    plugins: { updater: {
      pubkey: $key,
      endpoints: ["http://127.0.0.1:28377/latest.json"],
      dangerousInsecureTransportProtocol: true
    } }
  }' >"$out/config.json"
  # With the settings of the new version: lighter ones compile every dependency again.
  MARKYN_UPDATE_TEST=1 build "$out" 0.0.1 --config "$out/config.json"
fi
ls -l "$out" >&2
