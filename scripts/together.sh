#!/usr/bin/env bash
# Runs several commands at the same time, prints what each one said once it has ended, and fails
# when any of them failed.
#
# Usage: scripts/together.sh <command> [argument...] [-- <command> [argument...]]...
set -euo pipefail
work=$(mktemp -d "${TMPDIR:-/tmp}/markyn-together.XXXXXX")
trap 'rm -rf "$work"' EXIT

names=() pids=() command=()
start() {
  [ ${#command[@]} -gt 0 ] || { echo 'together.sh: an empty command' >&2; exit 2; }
  "${command[@]}" >"$work/${#pids[@]}" 2>&1 </dev/null &
  pids+=($!) names+=("${command[*]}") command=()
}
for word in "$@"; do
  if [ "$word" = -- ]; then start; else command+=("$word"); fi
done
start

failed=0
for i in "${!pids[@]}"; do
  code=0
  wait "${pids[$i]}" || code=$?
  printf '\n--> %s\n' "${names[$i]}"
  cat "$work/$i"
  if [ "$code" != 0 ]; then
    echo "together.sh: failed with $code: ${names[$i]}" >&2
    failed=1
  fi
done
exit "$failed"
