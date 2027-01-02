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
  rpm --query --queryformat "%{VENDOR}\n" markyn | grep -q Tyldra || fail "no vendor"
fi
for name in LICENSE THIRD-PARTY-NOTICES; do
  [ -s "/usr/lib/Markyn/$name.txt" ] || fail "no $name.txt"
done
if ldd /usr/bin/markyn | grep "not found"; then fail "a library is missing"; fi
ls /usr/share/applications/*arkyn*.desktop /usr/share/icons/hicolor/128x128/apps/markyn.png
printf "# Hello\n" >/tmp/hello.md
code=0
timeout 20 dbus-run-session -- xvfb-run -a markyn /tmp/hello.md || code=$?
[ "$code" = 124 ] || fail "the app ended by itself with $code"
# Its own uninstall, first beside another package of Tyldra, whose repository then stays.
if [ "$KIND" = deb ]; then
  mkdir -p /other/DEBIAN /etc/apt/keyrings
  printf "Package: other\nVersion: 1\nArchitecture: all\nMaintainer: Tyldra <x@example.com>\nDescription: test\n" >/other/DEBIAN/control
  dpkg-deb --build /other /other.deb >/dev/null
  dpkg --install /other.deb >/dev/null
  repository="/etc/apt/sources.list.d/tyldra.sources /etc/apt/keyrings/tyldra.asc /var/lib/apt/lists/tyldra.github.io_packages_test"
else
  dnf install -y -q rpm-build >/dev/null
  printf "Name: other\nVersion: 1\nRelease: 1\nSummary: test\nLicense: none\nVendor: Tyldra\nBuildArch: noarch\n%%description\ntest\n%%files\n" >/other.spec
  rpmbuild -bb --quiet --define "_rpmdir /other" /other.spec
  # Since Fedora 45, rpm itself refuses a package without a signature.
  dnf install -y -q /other/noarch/other-1-1.noarch.rpm >/dev/null
  repository="/etc/yum.repos.d/tyldra.repo"
fi
touch $repository
for others in stays goes; do
  mkdir -p "$HOME/.config/Markyn"
  if markyn --uninstall; then fail "it removes without being told --yes"; fi
  [ -e /usr/bin/markyn ] || fail "listing what goes removed the program"
  markyn --uninstall --yes
  [ ! -e /usr/bin/markyn ] || fail "it left the program"
  ls /usr/share/applications/*arkyn*.desktop 2>/dev/null && fail "it left the menu entry"
  sleep 3
  for place in "$HOME/.config/Markyn" "$HOME/.local/share/com.tyldra.markyn" "$HOME/.cache/com.tyldra.markyn"; do
    [ ! -e "$place" ] || fail "it left $place"
  done
  for file in $repository; do
    if [ "$others" = stays ]; then
      [ -e "$file" ] || fail "it removed $file, which another package needs"
    else
      [ ! -e "$file" ] || fail "it left $file"
    fi
  done
  if [ "$others" = stays ]; then
    if [ "$KIND" = deb ]; then
      dpkg --purge other >/dev/null
      rm $repository
      apt-get install -y -qq /markyn.deb >/dev/null
    else
      rpm --erase other
      rm $repository
      dnf install -y -q /markyn.rpm >/dev/null
    fi
    touch $repository
  fi
done
echo "installed, opened and removed"
'
