#!/usr/bin/env bash
# Prints a version's section of CHANGELOG.md, which is its page on GitHub, with how to install it.
#
# Usage: scripts/release-notes.sh <version> [--draft]
#
# --draft takes the Unreleased section when the version has none yet, for dry runs.
#
# Fails when the section is missing or has no Action needed and, after 1.2.0, when it does not open with
# one sentence in bold that sums the release up.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
version=${1:?Usage: scripts/release-notes.sh <version> [--draft]}
section() {
  awk -v heading="$1" '
    index($0, heading) == 1 { take = 1; next }
    take && (/^## / || /^\[[^]]+\]: /) { exit }
    take { print }' CHANGELOG.md
}
notes=$(section "## [$version]")
draft=false
if [ -z "$notes" ] && [ "${2:-}" = --draft ]; then
  notes=$(section '## [Unreleased]')
  draft=true
fi
if [ -z "$notes" ]; then
  echo "release-notes.sh: CHANGELOG.md has nothing about $version" >&2
  exit 1
fi
grep -q '^### Action needed' <<<"$notes" || {
  echo "release-notes.sh: the section of $version has no Action needed" >&2
  exit 1
}
# Versions up to 1.2.0 stay as published, and Unreleased gets its summary with its version.
after_1_2_0() {
  local major minor patch
  IFS=. read -r major minor patch <<<"$1"
  ((major > 1 || (major == 1 && (minor > 2 || (minor == 2 && patch > 0)))))
}
if [ "$draft" = false ] && after_1_2_0 "$version"; then
  first=$(sed -n '/[^[:space:]]/{p;q;}' <<<"$notes")
  [[ $first =~ ^\*\*.+\*\*$ ]] || {
    echo "release-notes.sh: the section of $version must open with one sentence in bold, on one line, that sums it up" >&2
    exit 1
  }
fi
# GitHub shows a line break where the file only wraps.
awk '
  function flush() { if (held != "") print held; held = "" }
  /^$/ || /^#/ || /^[|<>]/ { flush(); print; next }
  /^- / || held == "" { flush(); held = $0; next }
  { sub(/^ +/, ""); held = held " " $0 }
  END { flush() }' <<<"$notes"
previous=$(awk -v heading="## [$version]" '
  take && /^## \[[0-9]/ && !found { sub(/^## \[/, ""); sub(/\].*/, ""); print; found = 1 }
  index($0, heading) == 1 { take = 1 }' CHANGELOG.md)
# Versions after 1.3.0 have no version in their file names.
after_1_3_0() {
  local major minor patch
  IFS=. read -r major minor patch <<<"$1"
  ((major > 1 || (major == 1 && (minor > 3 || (minor == 3 && patch > 0)))))
}
files="https://github.com/tyldra/markyn/releases/download/v$version/markyn"
if ! after_1_3_0 "$version"; then files="$files-$version"; fi
cat <<NOTES

## Install

| System | Download |
| --- | --- |
| **macOS** 26 or later | \`brew install --cask tyldra/tools/markyn\`, or [the disk image]($files-macos.dmg) |
| **Windows** 10 or later (preview) | [The installer]($files-windows-x86_64-setup.exe) |
| **Linux** (preview) | [AppImage]($files-linux-x86_64.AppImage), .deb and .rpm, also for ARM |

The Mac app is not notarized and the Windows installer is not signed, so both systems stop the first start of a download. [Installing Markyn](https://github.com/tyldra/markyn#install) says how to open it, and has every other way to install. The .rpm here has no signature; the one from the dnf repository described there has.

Every file here was built by GitHub Actions from this version's tag. To check one:

\`\`\`sh
gh attestation verify <file> --repo tyldra/markyn
\`\`\`
NOTES
if [ -n "$previous" ]; then
  printf '\nEvery change: https://github.com/tyldra/markyn/compare/v%s...v%s\n' "$previous" "$version"
fi
