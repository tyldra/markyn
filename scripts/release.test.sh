#!/usr/bin/env bash
# Checks what the release scripts refuse and print, without building or publishing anything.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
fail() { echo "release.test: $*" >&2; exit 1; }
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-release-test.XXXXXX")
trap 'rm -rf "$work"' EXIT

# The folder does not exist, so the script ends at once should its guard be gone.
for set in CI=true 'CI=true GITHUB_ACTIONS=true' 'CI=true RELEASE_E2E=true'; do
  code=0
  # shellcheck disable=SC2086 # split into the variables it stands for
  said=$(env -u CI -u GITHUB_ACTIONS -u RELEASE_E2E $set scripts/e2e-test.sh "$work/none" "$work/pictures" 2>&1) || code=$?
  [[ "$code" = 2 && "$said" == *'only in release.yml'* ]] || fail "e2e-test.sh ran with $set: $code, $said"
done

notes=$(scripts/release-notes.sh 1.1.0)
[[ "$notes" == *'compare/v1.0.2...v1.1.0'* ]] || fail 'the notes do not link the changes since the version before'
[[ "$notes" == *'not notarized'* ]] || fail 'the notes do not say that the systems stop the first start'
if [[ "$(scripts/release-notes.sh 1.0.0)" == */compare/* ]]; then fail 'the first version is compared with nothing'; fi

# A copy of the script with a changelog of its own.
mkdir "$work/scripts"
cp scripts/release-notes.sh scripts/changelog.sh "$work/scripts/"
action='### Action needed\n\nNone. This release needs no changes from you.\n\n### Fixed\n\n- It stays.\n'
printf '## [Unreleased]\n\n%b' "$action" >"$work/CHANGELOG.md"
"$work/scripts/release-notes.sh" 1.2.1 --draft >/dev/null || fail 'a dry run asked for the summary of a version that has none yet'
printf '## [1.2.1]\n\n%b' "$action" >"$work/CHANGELOG.md"
if "$work/scripts/release-notes.sh" 1.2.1 >/dev/null 2>&1; then fail 'a version without a summary passed'; fi
printf '## [1.2.1]\n\n**It stays.**\n\n%b' "$action" >"$work/CHANGELOG.md"
[[ "$("$work/scripts/release-notes.sh" 1.2.1)" == *'**It stays.**'* ]] || fail 'the notes lost the summary'

printf '## [9.9.9]\n\n- A change without a link.\n' >"$work/changelog.md"
said=$(GITHUB_REPOSITORY=tyldra/markyn scripts/credits.sh 9.9.9 "$work/changelog.md")
[[ "$said" == *"nobody's credit was checked"* ]] || fail "credits.sh hid that it checked nothing: $said"
