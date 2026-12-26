#!/usr/bin/env bash
# Builds what the Finder shows for a Markdown file when the space bar is pressed: a small extension
# inside the Mac app. scripts/package.sh puts it there.
#
# Usage: scripts/quicklook.sh [arm64] [x86_64]          (default: this Mac's own kind)
#        scripts/quicklook.sh --check <picture.png> <file.md>...
#
# Writes src-tauri/target/quicklook/MarkynPreview.appex. --check draws each file with it, without a
# window and without installing anything; the picture is of the last.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source=src-tauri/quicklook
out=src-tauri/target/quicklook
bundle="$out/MarkynPreview.appex"

page() {
  rm -rf "$1"
  ./node_modules/.bin/vite build --mode quicklook --outDir "$1" --emptyOutDir --logLevel warn
  # Safari has read .woff2 for years, so the other two kinds of each font are dead weight.
  find "$1" \( -name '*.ttf' -o -name '*.woff' \) -delete
}
# compile <kind> <result> [argument...]
compile() {
  local kind=$1 result=$2
  shift 2
  xcrun swiftc -target "$kind-apple-macos15.0" -swift-version 6 -warnings-as-errors -O \
    -parse-as-library -module-name MarkynPreview "$@" -o "$result"
}

if [ "${1:-}" = --check ]; then
  mkdir -p "$out/check/Resources"
  page "$out/check/page"
  compile "$(uname -m)" "$out/check/Check" "$source/Preview.swift" "$source/Check.swift"
  picture=$2
  shift 2
  for file in "$@"; do "$out/check/Check" "$file" "$picture"; done
  exit 0
fi

[ $# -gt 0 ] || set -- "$(uname -m)"
rm -rf "$bundle"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
page "$bundle/Contents/Resources/page"
programs=()
for kind in "$@"; do
  compile "$kind" "$out/MarkynPreview-$kind" -application-extension -Xlinker -e -Xlinker _NSExtensionMain \
    "$source/Preview.swift"
  programs+=("$out/MarkynPreview-$kind")
done
lipo -create "${programs[@]}" -output "$bundle/Contents/MacOS/MarkynPreview"
cp "$source/Info.plist" "$bundle/Contents/Info.plist"
version=$(scripts/version.sh)
plutil -replace CFBundleShortVersionString -string "$version" "$bundle/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$bundle/Contents/Info.plist"
codesign --force --sign - --entitlements "$source/Preview.entitlements" "$bundle"
du -sh "$bundle" >&2
