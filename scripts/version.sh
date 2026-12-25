#!/usr/bin/env bash
# Prints the version of the app, and fails when package.json and Cargo.toml disagree.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
version=$(jq -r .version package.json | tr -d '\r')
crate=$(sed -n 's/^version = "\(.*\)"/\1/p' src-tauri/Cargo.toml | head -n 1 | tr -d '\r')
if [ "$version" != "$crate" ]; then
  echo "version.sh: package.json says $version and src-tauri/Cargo.toml says $crate" >&2
  exit 1
fi
echo "$version"
