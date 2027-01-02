#!/usr/bin/env bash
# Everything that must pass, the same here and in CI.
#
# Usage: scripts/check.sh [stage...]     Stages: page rust app scripts (default: these four)
#
#   page     lint, types, tests and build of the TypeScript and Svelte page
#   rust     format, Clippy and tests of the app around it, and the licenses of what goes into it
#   app      build the app and check it in its real web view, light and dark, without a window
#   native   the part of rust that differs between systems: Clippy and tests
#   open     the part of app that does: every element, saving, and on a Mac Quick Look
#   scripts  shellcheck, the tests of the other scripts, actionlint and zizmor
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ "$(uname -s)" = Darwin ]; then
  # As tauri build sets it. Where two stages differ, each compiles every library again.
  MACOSX_DEPLOYMENT_TARGET=$(plutil -extract bundle.macOS.minimumSystemVersion raw src-tauri/tauri.conf.json)
  export MACOSX_DEPLOYMENT_TARGET
fi

page() {
  ./node_modules/.bin/biome ci .
  ./node_modules/.bin/svelte-check --tsconfig ./tsconfig.json --fail-on-warnings
  bun test
  ./node_modules/.bin/vite build --logLevel warn
}

rust() {
  cargo fmt --manifest-path src-tauri/Cargo.toml --check
  bun scripts/notices.ts src-tauri/target/notices.txt
  native
}

native() {
  # The app embeds the built page, so it has to exist first.
  [ -d dist ] || ./node_modules/.bin/vite build --logLevel warn
  cd src-tauri
  cargo clippy --locked --all-targets -- -D warnings
  cargo test --locked
}

app() {
  open \
    -- scripts/smoke.sh demo light \
    -- scripts/smoke.sh demo/README.md dark \
    -- scripts/smoke.sh "demo/Examples/Project plan.md" light \
    -- scripts/smoke.sh demo/Examples/Components.mdx dark
}

open() {
  ./node_modules/.bin/tauri build --debug --no-bundle
  # A file by this name is also written to, to check saving by itself.
  work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-check.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  printf '# Throwaway\n\nSome text.\n' >"$work/Throwaway.md"
  # Side by side: a hidden page mostly waits, as its timers run once a second.
  scripts/together.sh scripts/smoke.sh demo/Everything.md dark \
    -- scripts/smoke.sh "$work/Throwaway.md" light "$@"
  if [ "$(uname -s)" = Darwin ]; then
    scripts/quicklook.sh --check "$work/preview.png" demo/Everything.md demo/Examples/Components.mdx
  fi
}

scripts() {
  shellcheck scripts/*.sh
  scripts/ci-scope.test.sh
  scripts/together.test.sh
  scripts/release.test.sh
  scripts/changelog-check.test.sh
  actionlint
  zizmor --offline .github
}

if [ $# -eq 0 ]; then set -- page rust app scripts; fi
for stage in "$@"; do
  case $stage in
    page | rust | app | scripts | native | open) ;;
    *) echo "check.sh: no stage named $stage" >&2; exit 2 ;;
  esac
  printf '\n==> %s\n' "$stage"
  (set -euo pipefail; "$stage")
done
printf '\nAll checks passed.\n'
