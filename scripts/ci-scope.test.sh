#!/usr/bin/env bash
# Checks that scripts/ci-scope.sh picks the right areas. Add a case with every new list entry.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

failed=0
# expect "<page> <rust> <mac> <scripts>" <path>...
expect() {
  local want=$1 got
  shift
  got=$(scripts/ci-scope.sh classify "$@" 2>/dev/null | sed 's/.*=//' | paste -sd ' ' -)
  if [ "$got" != "$want" ]; then
    echo "ci-scope.test: $* gave '$got', not '$want'" >&2
    failed=1
  fi
}

# Documents need nothing.
expect 'false false false false' README.md docs/customization.md docs/assets/screenshots/page-dark.png LICENSE
expect 'false false false false' .github/ISSUE_TEMPLATE/bug_report.yml .github/MAINTAINERS .github/PULL_REQUEST_TEMPLATE.md
# The demo's documents are what the app is checked with.
expect 'true false false false' demo/Everything.md
expect 'true false false false' src/editor.ts
expect 'true false false false' public/themes/nord-dark.css test/find.test.ts index.html
expect 'true false false false' bunfig.toml biome.json tsconfig.json vite.config.ts .editorconfig .gitignore
expect 'false true true false' src-tauri/src/main.rs rust-toolchain.toml
# Read by the page and the app.
expect 'true true true false' src/commands.json
expect 'true true true false' examples/user.css
expect 'true true true false' package.json
expect 'true true true false' bun.lock
expect 'true true true false' scripts/notices.ts
expect 'true false false false' scripts/notices.test.ts
# Shown by a Mac only.
expect 'true false true false' quicklook.html src/quicklook.ts
expect 'false false true false' src-tauri/quicklook/Preview.swift
expect 'false false true true' scripts/quicklook.sh
# A script that is also built into the app.
expect 'false true true true' scripts/unpin.sh
expect 'false false false true' src-tauri/dmg/background.tiff src-tauri/dmg/settings.py src-tauri/dmg/requirements.txt
# The page's linter reads it.
expect 'true false false true' src-tauri/dmg/background.html
expect 'true false false true' scripts/smoke.sh scripts/together.sh
expect 'false false false true' scripts/demo.sh .github/dependabot.yml .github/actionlint.yaml
expect 'false false false true' .github/workflows/pull-requests.yml
# What decides the checks, and anything unlisted, needs them all.
expect 'true true true true' .github/workflows/ci.yml
expect 'true true true true' .github/actions/setup-lint-tools/action.yml
expect 'true true true true' scripts/check.sh
expect 'true true true true' README.md something-new.toml
if [ "$(scripts/ci-scope.sh areas '' 2>/dev/null | grep -c true)" != 4 ]; then
  echo 'ci-scope.test: an unknown base must check everything' >&2
  failed=1
fi
exit "$failed"
