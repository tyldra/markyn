#!/usr/bin/env bash
# Runs Markyn from this folder on a copy of the demo files. Installs nothing: the documents and
# settings live in a temporary folder that goes away when you quit.
#
# Usage: scripts/demo.sh [file.md...]     (your own files open as they are, not as copies)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

[ -d node_modules ] || bun install --frozen-lockfile
./node_modules/.bin/tauri build --debug --no-bundle

work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-demo.XXXXXX")
trap 'rm -rf "$work"' EXIT
cp -R demo "$work/demo"
cp -R examples "$work/settings"

files=("$@")
if [ ${#files[@]} -eq 0 ]; then files=("$work/demo"); fi
echo "Markyn is running. Quit it, or press Ctrl+C here, to end the demo."
MARKYN_CONFIG_DIR="$work/settings" ./src-tauri/target/debug/markyn "${files[@]}"
