#!/usr/bin/env bash
# Makes one Mac app of the two that scripts/package.sh built for one kind of Mac each. Everything
# but the programs has to be the same in both.
#
# Usage: scripts/join-mac.sh <arm64.app.tar.gz> <x86_64.app.tar.gz> <app.tar.gz>
#
# Joining breaks the signature: scripts/package-mac.sh signs the result.
set -euo pipefail
[ $# -eq 3 ] || { echo 'Usage: scripts/join-mac.sh <arm64.app.tar.gz> <x86_64.app.tar.gz> <app.tar.gz>' >&2; exit 2; }
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-join.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/arm64" "$work/x86_64"
tar -xzf "$1" -C "$work/arm64"
tar -xzf "$2" -C "$work/x86_64"

for program in MacOS/markyn PlugIns/MarkynPreview.appex/Contents/MacOS/MarkynPreview; do
  arm64="$work/arm64/Markyn.app/Contents/$program"
  x86_64="$work/x86_64/Markyn.app/Contents/$program"
  lipo -create "$arm64" "$x86_64" -output "$work/both"
  [ "$(lipo -archs "$work/both" | tr " " "\n" | sort | xargs)" = "arm64 x86_64" ]
  # Written into the file, which keeps its permissions.
  cat "$work/both" >"$arm64"
  cat "$work/both" >"$x86_64"
done
if ! diff -r -x _CodeSignature "$work/arm64/Markyn.app" "$work/x86_64/Markyn.app"; then
  echo 'join-mac.sh: the two apps differ in more than their programs' >&2
  exit 1
fi
COPYFILE_DISABLE=1 tar -czf "$3" -C "$work/arm64" Markyn.app
