#!/usr/bin/env bash
# Builds what people download, for the system it runs on, into a folder:
#
#   macOS     markyn-<version>-macos.app.tar.gz     Apple silicon and Intel, signed ad hoc.
#                                                   scripts/package-mac.sh signs it and makes
#                                                   the disk image
#   Windows   markyn-<version>-windows-x86_64-setup.exe
#   Linux     markyn-<version>-linux-<arch>.AppImage, .deb and .rpm
#
# Usage: scripts/package.sh <folder>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ $# -eq 1 ] || { echo 'Usage: scripts/package.sh <folder>' >&2; exit 2; }
mkdir -p "$1"
out=$(cd "$1" && pwd)

version=$(scripts/version.sh)

case $(uname -s) in
  Darwin)
    bundles=src-tauri/target/universal-apple-darwin/release/bundle
    rm -rf "$bundles"
    ./node_modules/.bin/tauri build --ci --target universal-apple-darwin --bundles app >&2
    scripts/quicklook.sh arm64 x86_64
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
    COPYFILE_DISABLE=1 tar -czf "$out/markyn-$version-macos.app.tar.gz" -C "$bundles/macos" Markyn.app
    ;;
  Linux)
    bundles=src-tauri/target/release/bundle
    rm -rf "$bundles"
    arch=$(uname -m)
    ./node_modules/.bin/tauri build --ci --bundles deb,rpm,appimage >&2
    cp "$bundles"/appimage/*.AppImage "$out/markyn-$version-linux-$arch.AppImage"
    cp "$bundles"/deb/*.deb "$out/markyn-$version-linux-$arch.deb"
    cp "$bundles"/rpm/*.rpm "$out/markyn-$version-linux-$arch.rpm"
    scripts/rpm-vendor.sh "$out/markyn-$version-linux-$arch.rpm" >&2
    ;;
  MINGW* | MSYS*)
    bundles=src-tauri/target/release/bundle
    rm -rf "$bundles"
    ./node_modules/.bin/tauri build --ci --bundles nsis >&2
    cp "$bundles"/nsis/*-setup.exe "$out/markyn-$version-windows-x86_64-setup.exe"
    ;;
  *) echo "package.sh: nothing to build on $(uname -s)" >&2; exit 1 ;;
esac
ls -l "$out" >&2
