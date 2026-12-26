#!/usr/bin/env bash
# Names Tyldra as the vendor of an .rpm, which Tauri cannot do. The uninstall of another Tyldra
# tool looks for that name to tell whether the package repository they share is still in use.
#
# Usage: scripts/rpm-vendor.sh <package.rpm>     (replaces it; needs rpm, rpmbuild and cpio)
set -euo pipefail
[ $# -eq 1 ] || { echo 'Usage: scripts/rpm-vendor.sh <package.rpm>' >&2; exit 2; }
package=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
field() { rpm --query --package --nosignature --queryformat "%{$1}" "$package"; }

mkdir "$work/files"
# rpm2cpio says it failed when the size in the package is not the one it counted, as with Tauri's.
# Whether every file came through is checked at the end.
(cd "$work/files" && { rpm2cpio "$package" || true; } | cpio --extract --make-directories --quiet)
{
  # The program goes in as it was built.
  printf '%%global debug_package %%{nil}\n%%global __os_install_post %%{nil}\n%%global _build_id_links none\n'
  for name in Name Version Release License Summary URL; do echo "$name: $(field "$name")"; done
  echo 'Vendor: Tyldra'
  echo 'AutoReqProv: no'
  rpm --query --package --nosignature --requires "$package" | sed '/^rpmlib(/d; s/^/Requires: /'
  printf '%%description\n%s\n' "$(field Description)"
  printf '%%install\ncp -a "%s/." "%%{buildroot}"\n' "$work/files"
  printf '%%files\n%%defattr(-,root,root)\n'
  # Its own folders too, or an uninstall would leave them behind.
  rpm --query --package --nosignature --queryformat '[%{FILEMODES:perms} "%{FILENAMES}"\n]' "$package" |
    sed 's/^d[^ ]* /%dir /; s/^-[^ ]* //'
} >"$work/package.spec"
# Not --quiet, which hides its errors too.
rpmbuild -bb --target "$(field ARCH)" --define "_topdir $work/build" \
  --define '_binary_filedigest_algorithm 8' "$work/package.spec"
# Everything in it, with its mode and, for a file, its checksum.
files() { rpm --query --package --nosignature --queryformat '[%{FILENAMES} %{FILEMODES:perms} %{FILEDIGESTS}\n]' "$1" | sort; }
files "$package" >"$work/before"
grep -Eq '^/usr/bin/markyn .* [0-9a-f]{64}$' "$work/before"
files "$work"/build/RPMS/*/*.rpm | diff "$work/before" -
mv "$work"/build/RPMS/*/*.rpm "$package"
