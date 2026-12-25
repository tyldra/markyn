#!/usr/bin/env bash
# Which checks a change needs, for .github/workflows/ci.yml and for you.
#
# Usage:
#   scripts/ci-scope.sh areas <base>        the areas changed since <base>, new files included
#   scripts/ci-scope.sh classify <path>...  the areas for paths, without git
#
# Prints page=, rust= and scripts=, each true or false. An empty or unknown <base> means "check
# everything". So does a path that no list below names: add it to a list, and a case to
# scripts/ci-scope.test.sh, rather than let it skip checks.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# What decides how everything is checked.
is_full() {
  case $1 in
    .github/workflows/ci.yml | .github/actions/* | scripts/check.sh | scripts/ci-scope.sh) return 0 ;;
  esac
  return 1
}
# The page, and what the built app is checked with.
is_page() {
  case $1 in
    src/* | public/* | test/* | demo/* | examples/* | *.html | scripts/smoke.sh) return 0 ;;
    package.json | bun.lock | bunfig.toml | biome.json | tsconfig.json | vite.config.ts) return 0 ;;
    .editorconfig | .gitignore) return 0 ;;
  esac
  return 1
}
# The app around the page, and the files it is built from.
is_rust() {
  case $1 in
    src-tauri/* | rust-toolchain.toml | src/commands.json | examples/* | package.json) return 0 ;;
    # The Mac draws its Quick Look preview with these.
    quicklook.html | src/quicklook.ts | scripts/quicklook.sh) return 0 ;;
  esac
  return 1
}
is_scripts() {
  case $1 in
    *.sh | .github/workflows/* | .github/actionlint.yaml | .github/dependabot.yml) return 0 ;;
  esac
  return 1
}
# Files no check reads.
is_docs() {
  case $1 in
    demo/*) return 1 ;;
    *.md | docs/* | LICENSE | .github/ISSUE_TEMPLATE/* | .github/MAINTAINERS) return 0 ;;
  esac
  return 1
}

classify() {
  local page=false rust=false scripts=false path known
  for path in "$@"; do
    known=false
    if is_page "$path"; then page=true known=true; fi
    if is_rust "$path"; then rust=true known=true; fi
    if is_scripts "$path"; then scripts=true known=true; fi
    if is_docs "$path"; then known=true; fi
    if is_full "$path" || [ "$known" = false ]; then
      echo "ci-scope: $path needs every check" >&2
      page=true rust=true scripts=true
    fi
  done
  printf 'page=%s\nrust=%s\nscripts=%s\n' "$page" "$rust" "$scripts"
}

mode=${1:-}
[ $# -eq 0 ] || shift
case $mode in
  classify) classify "$@" ;;
  areas)
    base=${1:-}
    # A branch is compared with where it left the base, when history reaches that far.
    if [ -n "$base" ] && from=$(git merge-base "$base" HEAD 2>/dev/null || git rev-parse --verify --quiet "$base^{commit}") &&
      list=$(git -c core.quotePath=false diff --name-only --no-renames "$from" &&
        git -c core.quotePath=false ls-files --others --exclude-standard); then
      paths=()
      while IFS= read -r path; do
        if [ -n "$path" ]; then paths+=("$path"); fi
      done <<<"$list"
      classify ${paths[@]+"${paths[@]}"}
    else
      classify scripts/check.sh
    fi
    ;;
  *)
    echo 'Usage: scripts/ci-scope.sh areas <base> | classify <path>...' >&2
    exit 2
    ;;
esac
