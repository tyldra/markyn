#!/usr/bin/env bash
# Runs the checks that the Homebrew tap's CI runs, brew style and brew audit, on the cask
# scripts/cask.sh prints, so a release never opens a tap pull request that fails. It uses a
# throwaway tap, markyn-check/cask, and removes it again.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
taps="$(brew --repository)/Library/Taps"
config=$(mktemp -d)
trap 'rm -rf "$taps/markyn-check" "$config"' EXIT
if [ "${GITHUB_ACTIONS:-}" = true ]; then brew update --quiet; fi
export HOMEBREW_NO_AUTO_UPDATE=1
# Homebrew loads casks only from trusted taps. This trust store is private to the check.
export XDG_CONFIG_HOME=$config

casks="$taps/markyn-check/homebrew-cask/Casks"
mkdir -p "$casks"
scripts/cask.sh "$(scripts/version.sh)" "$(printf '0%.0s' {1..64})" >"$casks/markyn.rb"
brew trust --tap markyn-check/cask >/dev/null
brew style markyn-check/cask
brew audit --except=installed --tap=markyn-check/cask
