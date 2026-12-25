#!/usr/bin/env bash
# Installs a Linux package in a throwaway container as people do, opens the app on a display
# nobody sees, and removes it again.
#
# Usage: scripts/package-test.sh <markyn-<version>-linux-<arch>.deb or .rpm> <image>
set -euo pipefail
if [ $# -ne 2 ]; then
  echo 'Usage: scripts/package-test.sh <package> <image>' >&2
  exit 2
fi
package=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
case $package in
  *.deb) kind=deb ;;
  *.rpm) kind=rpm ;;
  *) echo "package-test.sh: not a package: $1" >&2; exit 2 ;;
esac
echo "==> $(basename "$package") on $2"
docker run --rm --volume "$package:/markyn.$kind:ro" --env "KIND=$kind" "$2" sh -euc '
fail() { echo "package-test.sh: $*" >&2; exit 1; }
if [ "$KIND" = deb ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq /markyn.deb >/dev/null
  apt-get install -y -qq xvfb xauth dbus >/dev/null
  dpkg-query --search /usr/bin/markyn
  dpkg-query --show --showformat "\${Maintainer}\n" markyn | grep -q Tyldra || fail "no maintainer"
else
  dnf install -y -q /markyn.rpm >/dev/null
  dnf install -y -q xorg-x11-server-Xvfb xauth dbus-daemon >/dev/null
  rpm --query --file /usr/bin/markyn
  # Tauri writes no vendor into this kind of package.
  rpm --query --queryformat "%{URL}\n" markyn | grep -q /tyldra/markyn || fail "no homepage"
fi
if ldd /usr/bin/markyn | grep "not found"; then fail "a library is missing"; fi
ls /usr/share/applications/*arkyn*.desktop /usr/share/icons/hicolor/128x128/apps/markyn.png
printf "# Hello\n" >/tmp/hello.md
code=0
timeout 20 dbus-run-session -- xvfb-run -a markyn /tmp/hello.md || code=$?
[ "$code" = 124 ] || fail "the app ended by itself with $code"
if [ "$KIND" = deb ]; then apt-get remove -y -qq markyn >/dev/null; else dnf remove -y -q markyn >/dev/null; fi
[ ! -e /usr/bin/markyn ] || fail "removing it left the program"
ls /usr/share/applications/*arkyn*.desktop 2>/dev/null && fail "removing it left the menu entry"
echo "installed, opened and removed"
'
