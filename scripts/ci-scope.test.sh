#!/usr/bin/env bash
# Checks that scripts/ci-scope.sh picks the right areas. Add a case with every new list entry.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

failed=0
# expect "<page> <rust> <scripts>" <path>...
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
expect 'false false false' README.md docs/customization.md docs/assets/screenshots/page-dark.png LICENSE
expect 'false false false' .github/ISSUE_TEMPLATE/bug_report.yml .github/MAINTAINERS .github/PULL_REQUEST_TEMPLATE.md
# The demo's documents are what the app is checked with.
expect 'true false false' demo/Everything.md
expect 'true false false' src/editor.ts
expect 'true false false' public/themes/nord-dark.css test/find.test.ts index.html
expect 'true false false' bun.lock bunfig.toml biome.json tsconfig.json vite.config.ts .editorconfig .gitignore
expect 'false true false' src-tauri/src/main.rs rust-toolchain.toml
# Read by the page and the app.
expect 'true true false' src/commands.json
expect 'true true false' examples/user.css
expect 'true true false' package.json
expect 'true true false' quicklook.html src/quicklook.ts
expect 'false true true' scripts/quicklook.sh
expect 'true false true' scripts/smoke.sh
expect 'false false true' scripts/demo.sh .github/dependabot.yml .github/actionlint.yaml
expect 'false false true' .github/workflows/pull-requests.yml
# What decides the checks, and anything unlisted, needs them all.
expect 'true true true' .github/workflows/ci.yml
expect 'true true true' .github/actions/setup-lint-tools/action.yml
expect 'true true true' scripts/check.sh
expect 'true true true' README.md something-new.toml
if [ "$(scripts/ci-scope.sh areas '' 2>/dev/null | grep -c true)" != 3 ]; then
  echo 'ci-scope.test: an unknown base must check everything' >&2
  failed=1
fi
exit "$failed"
