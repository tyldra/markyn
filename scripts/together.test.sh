#!/usr/bin/env bash
# Checks that scripts/together.sh waits for every command, prints them all and never hides a failure.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
fail() { echo "together.test: $*" >&2; exit 1; }

said=$(scripts/together.sh echo 'one two' -- sh -c 'sleep 0.2; echo three') || fail 'two good commands failed'
[[ "$said" == *$'\none two'* && "$said" == *$'\nthree'* ]] || fail "printed: $said"
for bad in 'false -- true' 'true -- false' 'true -- no-such-command'; do
  # shellcheck disable=SC2086 # split into the arguments it stands for
  if scripts/together.sh $bad >/dev/null 2>&1; then fail "passed: $bad"; fi
done
if scripts/together.sh >/dev/null 2>&1; then fail 'passed without a command'; fi
