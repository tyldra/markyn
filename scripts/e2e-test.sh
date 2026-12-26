#!/usr/bin/env bash
# Uses the downloads as people do, on a machine that is thrown away afterwards: installs, opens and
# removes them.
#
# Usage: scripts/e2e-test.sh <folder> <pictures folder>     (after scripts/package.sh)
#
# It installs into the real places, so it runs only in CI. The pictures show the screen after each
# step.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [ $# -ne 2 ]; then
  echo 'Usage: scripts/e2e-test.sh <folder> <pictures folder>' >&2
  exit 2
fi
if [ "${CI:-}" != true ]; then
  echo 'e2e-test.sh: this installs Markyn for real, so it runs only in CI' >&2
  exit 2
fi
new=$(cd "$1" && pwd)
mkdir -p "$2"
pictures=$(cd "$2" && pwd)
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
    picture() { screencapture -x "$pictures/$1.png" || true; }
    running() { pgrep -f "$program" >/dev/null; }
    stop() { pkill -f "$program" || true; }
    ;;
  Linux)
    program="$work/Markyn.AppImage"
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
is_version() { [ "$(installed)" = "$version" ]; }

case $(uname -s) in
  Darwin)
    say 'The archive that updates a copy'
    tar -xzf "$new/markyn-$version-macos.app.tar.gz" -C /Applications
    is_version || fail "the archive holds another version"
    codesign --verify --strict --verbose=2 "$app"
    rm -rf "$app"

    say 'The disk image'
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
    types=$(plutil -extract CFBundleDocumentTypes raw "$app/Contents/Info.plist")
    for ((type = 0; type < types; type++)); do
      icon=$(plutil -extract "CFBundleDocumentTypes.$type.CFBundleTypeIconFile" raw "$app/Contents/Info.plist") &&
        [ -s "$app/Contents/Resources/$icon.icns" ] || fail 'no icon for the files it opens'
    done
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
  Linux)
    say 'The AppImage'
    cp "$new/markyn-$version-linux-$(uname -m).AppImage" "$program"
    chmod +x "$program"
    "$program" "$page" >"$work/app.log" 2>&1 &
    wait_for 60 'the app to open' running
    sleep 12
    running || fail 'the app did not stay open'
    picture appimage
    stop
    ;;
  *)
    say 'The installer'
    MSYS_NO_PATHCONV=1 "$new/markyn-$version-windows-x86_64-setup.exe" /S
    wait_for 60 'the app to be installed' is_version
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
