#!/usr/bin/env bash
# Opens a file in the real app without showing a window and prints a report from its web view.
# Fails when a picture does not load, the text changes, a document could run code, or the user's
# styles or settings do not work. Settings live in a temporary folder.
#
# Usage: scripts/smoke.sh [file.md] [light|dark]     (after: tauri build --debug --no-bundle)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

file=${1:-demo/README.md}
appearance=${2:-light}
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-smoke.XXXXXX")
trap 'rm -rf "$work"' EXIT
printf '{ "appearance": "%s" }\n' "$appearance" >"$work/settings.json"
echo ':root { --smoke: on; } #title-bar button { --smoke-part: on; }' >"$work/user.css"
mkdir "$work/icons"
echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg>' \
  >"$work/icons/find.svg"

MARKYN_CONFIG_DIR="$work" MARKYN_SMOKE_REPORT="$work/report.json" \
  ./src-tauri/target/debug/markyn "$file" &
app=$!
for _ in $(seq 180); do
  if ! kill -0 "$app" 2>/dev/null; then break; fi
  sleep 0.5
done
if kill "$app" 2>/dev/null; then
  echo 'smoke.sh: the app did not report within 90 seconds' >&2
  exit 1
fi
cat "$work/report.json"
grep -q '"failures": \[\]' "$work/report.json"
# What was opened is listed for next time.
grep -q '"path"' "$work/recent.json"
