#!/usr/bin/env bash
# Builds what people download, for the system it runs on, into a folder:
#
#   macOS     markyn-<version>-macos.app.tar.gz     Apple silicon and Intel, signed ad hoc.
#                                                   scripts/package-mac.sh signs it and makes
#                                                   the disk image
#   Windows   markyn-<version>-windows-x86_64-setup.exe
#   Linux     markyn-<version>-linux-<arch>.AppImage, .deb and .rpm
#
# Usage: scripts/package.sh <folder> [arm64|x86_64]
#
# With a kind of Mac it builds for that one alone, markyn-<version>-macos-<kind>.app.tar.gz. Two
# machines do that at the same time for a release, and scripts/join-mac.sh makes one app of both.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case $#:${2:-} in
  1: | 2:arm64 | 2:x86_64) ;;
  *) echo 'Usage: scripts/package.sh <folder> [arm64|x86_64]' >&2; exit 2 ;;
esac
kind=${2:-}
mkdir -p "$1"
out=$(cd "$1" && pwd)

version=$(scripts/version.sh)

# Every download carries Markyn's license and those of what is built into it.
bun scripts/notices.ts src-tauri/target/notices.txt >&2
licenses='{ "bundle": { "resources": {
  "../LICENSE": "LICENSE.txt", "target/notices.txt": "THIRD-PARTY-NOTICES.txt" } } }'

case $(uname -s) in
  Darwin)
    case $kind in
      arm64) target=aarch64-apple-darwin ;;
      x86_64) target=x86_64-apple-darwin ;;
      *) target=universal-apple-darwin ;;
    esac
    bundles=src-tauri/target/$target/release/bundle
    rm -rf "$bundles"
    ./node_modules/.bin/tauri build --ci --config "$licenses" --target "$target" --bundles app >&2
    if [ -n "$kind" ]; then scripts/quicklook.sh "$kind"; else scripts/quicklook.sh arm64 x86_64; fi
    mkdir -p "$bundles/macos/Markyn.app/Contents/PlugIns"
    ditto src-tauri/target/quicklook/MarkynPreview.appex "$bundles/macos/Markyn.app/Contents/PlugIns/MarkynPreview.appex"
    # What the Finder shows for the files Markyn opens. Tauri has no setting for it.
    contents="$bundles/macos/Markyn.app/Contents"
    cp src-tauri/icons/document.icns "$contents/Resources/document.icns"
    types=$(plutil -extract CFBundleDocumentTypes raw "$contents/Info.plist")
    for ((type = 0; type < types; type++)); do
      plutil -insert "CFBundleDocumentTypes.$type.CFBundleTypeIconFile" -string document "$contents/Info.plist"
    done
    codesign --force --sign - "$bundles/macos/Markyn.app"
    # Without the extra files that hold a Mac's own attributes.
    COPYFILE_DISABLE=1 tar -czf "$out/markyn-$version-macos${kind:+-$kind}.app.tar.gz" -C "$bundles/macos" Markyn.app
    ;;
  Linux)
    bundles=src-tauri/target/release/bundle
    rm -rf "$bundles"
    arch=$(uname -m)
    ./node_modules/.bin/tauri build --ci --config "$licenses" --bundles deb,rpm,appimage >&2
    cp "$bundles"/appimage/*.AppImage "$out/markyn-$version-linux-$arch.AppImage"
    cp "$bundles"/deb/*.deb "$out/markyn-$version-linux-$arch.deb"
    cp "$bundles"/rpm/*.rpm "$out/markyn-$version-linux-$arch.rpm"
    scripts/rpm-vendor.sh "$out/markyn-$version-linux-$arch.rpm" >&2
    ;;
  MINGW* | MSYS*)
    bundles=src-tauri/target/release/bundle
    rm -rf "$bundles"
    ./node_modules/.bin/tauri build --ci --config "$licenses" --bundles nsis >&2
    cp "$bundles"/nsis/*-setup.exe "$out/markyn-$version-windows-x86_64-setup.exe"
    ;;
  *) echo "package.sh: nothing to build on $(uname -s)" >&2; exit 1 ;;
esac
ls -l "$out" >&2
