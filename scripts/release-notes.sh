#!/usr/bin/env bash
# Prints a version's section of CHANGELOG.md, which is its page on GitHub, with how to install it.
#
# Usage: scripts/release-notes.sh <version> [--draft]
#
# --draft takes the Unreleased section when the version has none yet, for dry runs.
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
if [ -z "$notes" ] && [ "${2:-}" = --draft ]; then notes=$(section '## [Unreleased]'); fi
if [ -z "$notes" ]; then
  echo "release-notes.sh: CHANGELOG.md has nothing about $version" >&2
  exit 1
fi
grep -q '^### Action needed' <<<"$notes" || {
  echo "release-notes.sh: the section of $version has no Action needed" >&2
  exit 1
}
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
cat <<NOTES

## Install

| System | Download |
| --- | --- |
| **macOS** 26 or later | \`brew install --cask tyldra/tools/markyn\`, or [the disk image](https://github.com/tyldra/markyn/releases/download/v$version/markyn-$version-macos.dmg) |
| **Windows** 10 or later (preview) | [The installer](https://github.com/tyldra/markyn/releases/download/v$version/markyn-$version-windows-x86_64-setup.exe) |
| **Linux** (preview) | [AppImage](https://github.com/tyldra/markyn/releases/download/v$version/markyn-$version-linux-x86_64.AppImage), .deb and .rpm, also for ARM |

The Mac app is not notarized and the Windows installer is not signed, so both systems stop the first start of a download. [Installing Markyn](https://github.com/tyldra/markyn#install) says how to open it, and has every other way to install. The .rpm here has no signature; the one from the dnf repository described there has.

Every file here was built by GitHub Actions from this version's tag. To check one:

\`\`\`sh
gh attestation verify <file> --repo tyldra/markyn
\`\`\`
NOTES
if [ -n "$previous" ]; then
  printf '\nEvery change: https://github.com/tyldra/markyn/compare/v%s...v%s\n' "$previous" "$version"
fi
