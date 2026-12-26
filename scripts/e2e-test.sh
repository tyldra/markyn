#!/usr/bin/env bash
# Uses the downloads as people do, on a machine that is thrown away afterwards: installs version
# 0.0.1, lets it update itself to the new one, then installs, opens and removes the new one.
#
# Usage: scripts/e2e-test.sh <folder> <old folder> <pictures folder>     (after scripts/package.sh)
#
# It installs into the real places, so it runs only in CI. The pictures show the screen after each
# step.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [ $# -ne 3 ]; then
  echo 'Usage: scripts/e2e-test.sh <folder> <old folder> <pictures folder>' >&2
  exit 2
fi
if [ "${CI:-}" != true ]; then
  echo 'e2e-test.sh: this installs Markyn for real, so it runs only in CI' >&2
  exit 2
fi
new=$(cd "$1" && pwd) old=$(cd "$2" && pwd)
mkdir -p "$3"
pictures=$(cd "$3" && pwd)
version=$(scripts/version.sh)
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/markyn-e2e.XXXXXX")
cp -R demo "$work/demo"
page="$work/demo/Everything.md"

say() { printf '\n==> %s\n' "$*"; }
fail() {
  echo "::error::e2e-test.sh: $*"
  picture failed
  tail -n 40 "$work"/*.log || true
  exit 1
}
# wait_for <seconds> <what> <command>...
wait_for() {
  local tries=$1 what=$2
  shift 2
  while ! "$@"; do
    tries=$((tries - 1))
    [ "$tries" -gt 0 ] || fail "waited too long for $what"
    sleep 1
  done
  echo "ok: $what"
}
gone() { [ ! -e "$1" ]; }

case $(uname -s) in
  Darwin)
    app=/Applications/Markyn.app
    program="$app/Contents/MacOS/markyn"
    installed() { /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist" 2>/dev/null; }
    install_old() { tar -xzf "$old/markyn-0.0.1-macos.app.tar.gz" -C /Applications; }
    picture() { screencapture -x "$pictures/$1.png" || true; }
    running() { pgrep -f "$program" >/dev/null; }
    stop() { pkill -f "$program" || true; }
    ;;
  Linux)
    program="$work/Markyn.AppImage"
    installed() { if cmp -s "$program" "$new/markyn-$version-linux-$(uname -m).AppImage"; then echo "$version"; else echo old; fi; }
    install_old() { cp "$old/markyn-0.0.1-linux-$(uname -m).AppImage" "$program" && chmod +x "$program"; }
    picture() { import -window root "$pictures/$1.png" || true; }
    running() { pgrep -x markyn >/dev/null; }
    stop() { pkill -x markyn || true; }
    ;;
  *)
    folder=$(cygpath "$LOCALAPPDATA")/Markyn
    program="$folder/markyn.exe"
    installed() {
      [ -f "$program" ] || return 0
      powershell -NoProfile -Command "(Get-Item '$(cygpath -w "$program")').VersionInfo.ProductVersion" | tr -d '\r'
    }
    install_old() { MSYS_NO_PATHCONV=1 "$old/markyn-0.0.1-windows-x86_64-setup.exe" /S; }
    picture() {
      powershell -NoProfile -Command "
        Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        \$area = [Windows.Forms.Screen]::PrimaryScreen.Bounds
        \$image = New-Object Drawing.Bitmap \$area.Width, \$area.Height
        [Drawing.Graphics]::FromImage(\$image).CopyFromScreen(0, 0, 0, 0, \$image.Size)
        \$image.Save('$(cygpath -w "$pictures/$1.png")')" || true
    }
    running() { grep -qi markyn.exe <<<"$(tasklist //FI 'IMAGENAME eq markyn.exe')"; }
    stop() { taskkill //F //IM markyn.exe >/dev/null 2>&1 || true; }
    ;;
esac
updated() { [ "$(installed)" = "$version" ]; }

say 'Version 0.0.1 updates itself'
install_old
wait_for 60 'the old version to be installed' test -f "$program"
[ "$(installed)" != "$version" ] || fail 'the old version is the new one'
mkdir "$work/feed"
cp "$new"/markyn-* "$work/feed/"
TAURI_SIGNING_PRIVATE_KEY=$(cat "$old/test.key") TAURI_SIGNING_PRIVATE_KEY_PASSWORD='' \
  scripts/update-feed.sh "$work/feed" "$version" http://127.0.0.1:28377 --partial >"$work/latest.json"
python=$(command -v python3 || command -v python)

# A download that was changed on the way is refused, and the old version stays.
for file in "$work"/feed/markyn-*; do printf 'x' >>"$file"; done
cp "$work/latest.json" "$work/feed/latest.json"
"$python" -m http.server 28377 --bind 127.0.0.1 --directory "$work/feed" >"$work/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
# Another program there would answer in its place, and the test would wait for nothing.
sleep 1
kill -0 "$server" 2>/dev/null || fail 'port 28377 is taken'
# It asks for the machine's own name before it answers, which can take long on a Mac.
wait_for 90 'the server to answer' curl -fsS --max-time 2 -o /dev/null http://127.0.0.1:28377/latest.json
"$program" "$page" >"$work/refused.log" 2>&1 &
fetched() { grep -Eq '"GET /markyn-[^"]*" 200' "$work/server.log"; }
wait_for 90 'the changed download to be fetched' fetched
sleep 10
running || fail 'the old version ended after a bad download'
updated && fail 'a changed download was installed'
echo 'ok: a changed download is refused'
picture refused
stop
sleep 2

cp "$new"/markyn-* "$work/feed/"
"$program" "$page" >"$work/update.log" 2>&1 &
wait_for 180 'the new version to be in place' updated
wait_for 60 'the new version to open' running
sleep 12
running || fail 'the new version did not stay open'
picture updated
stop
sleep 2

case $(uname -s) in
  Darwin)
    say 'The disk image'
    codesign --verify --strict --verbose=2 "$app"
    rm -rf "$app"
    hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/volume" "$new/markyn-$version-macos.dmg"
    [ "$(readlink "$work/volume/Applications")" = /Applications ] || fail 'no link to Applications'
    [ -s "$work/volume/.DS_Store" ] && [ -s "$work/volume/.background.tiff" ] || fail 'the disk image has no look'
    ditto "$work/volume/Markyn.app" "$app"
    hdiutil detach -quiet "$work/volume"
    # As Finder shows it to someone who opens the download.
    open "$new/markyn-$version-macos.dmg"
    sleep 8
    picture disk-image
    hdiutil detach -quiet /Volumes/Markyn || hdiutil detach -quiet -force /Volumes/Markyn
    codesign --verify --strict "$app"
    [ "$(lipo -archs "$program" | wc -w | tr -d ' ')" = 2 ] || fail 'not for both kinds of Mac'
    open -a "$app" "$page"
    wait_for 30 'the app to open' running
    sleep 12
    picture image
    stop
    previewed() { pgrep -x MarkynPreview >/dev/null; }
    registered() { grep -q com.tyldra.markyn.preview <<<"$(pluginkit -m -i com.tyldra.markyn.preview)"; }
    wait_for 30 'macOS to know the Quick Look preview' registered
    for file in Everything.md Examples/Components.mdx; do
      qlmanage -p "$work/demo/$file" >/dev/null 2>&1 &
      wait_for 30 "Quick Look to use it for $file" previewed
      sleep 8
      picture "space-$(basename "$file")"
      pkill -x qlmanage || true
      pkill -x MarkynPreview || true
      sleep 2
    done
    rm -rf "$app"

    say 'Homebrew'
    # As an install does by itself: a machine's Homebrew can be too old for the cask.
    brew update --quiet
    export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 XDG_CONFIG_HOME="$work/brew"
    casks="$(brew --repository)/Library/Taps/markyn-e2e/homebrew-cask/Casks"
    mkdir -p "$casks"
    sum=$(shasum -a 256 "$new/markyn-$version-macos.dmg" | cut -d ' ' -f 1)
    scripts/cask.sh "$version" "$sum" |
      sed "s|^  url .*|  url \"file://$new/markyn-$version-macos.dmg\"|" >"$casks/markyn.rb"
    brew trust --tap markyn-e2e/cask >/dev/null
    brew install --cask markyn-e2e/cask/markyn
    if grep -q com.apple.quarantine <<<"$(xattr -r "$app")"; then fail 'Homebrew left the app blocked'; fi
    grep -q '"Markyn.app"' "$(brew --prefix)/Caskroom/markyn/.metadata/INSTALL_RECEIPT.json" ||
      fail "the receipt does not name the app, which installation.rs looks for"
    open -a "$app" "$page"
    wait_for 30 'the app to open' running
    sleep 5
    brew uninstall --cask --zap markyn-e2e/cask/markyn
    wait_for 20 'the app to be gone' gone "$app"
    wait_for 5 'the settings to be gone' gone "$HOME/Library/Application Support/Markyn"
    ;;
  Linux) ;;
  *)
    say 'The installer'
    MSYS_NO_PATHCONV=1 "$new/markyn-$version-windows-x86_64-setup.exe" /S
    wait_for 60 'the new version to be installed' updated
    "$program" "$page" &
    wait_for 30 'the app to open' running
    sleep 12
    picture installer
    stop
    sleep 2
    MSYS_NO_PATHCONV=1 "$folder/uninstall.exe" /S
    wait_for 60 'the program to be gone' gone "$program"
    ;;
esac
printf '\nEverything people download works.\n'
