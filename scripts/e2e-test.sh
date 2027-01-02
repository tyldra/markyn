#!/usr/bin/env bash
# Uses the downloads as people do, on a machine that is thrown away afterwards: installs, opens and
# removes them.
#
# Usage: scripts/e2e-test.sh <folder> <pictures folder>     (after scripts/package.sh)
#
# It installs into the real places and deletes Markyn's settings, so it runs only where release.yml
# sets RELEASE_E2E. Never set that on a Mac or PC someone uses. The pictures show the screen after
# each step.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [ $# -ne 2 ]; then
  echo 'Usage: scripts/e2e-test.sh <folder> <pictures folder>' >&2
  exit 2
fi
# CI alone is not enough: people and tools set it on their own computers.
if [ "${CI:-}" != true ] || [ "${GITHUB_ACTIONS:-}" != true ] || [ "${RELEASE_E2E:-}" != true ]; then
  echo 'e2e-test.sh: this removes a real Markyn and its settings, so it runs only in release.yml' >&2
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
# The licenses of Markyn and of what is built into it.
has_licenses() {
  [ -s "$1/LICENSE.txt" ] && [ -s "$1/THIRD-PARTY-NOTICES.txt" ] || fail "no licenses in $1"
}
gone() { [ ! -e "$1" ]; }
all_gone() {
  local place
  for place in "$@"; do
    if [ -e "$place" ]; then echo "still there: $place"; return 1; fi
  done
}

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
    has_licenses "$app/Contents/Resources"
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
    has_licenses "$app/Contents/Resources"
    [ "$(lipo -archs "$program" | wc -w | tr -d ' ')" = 2 ] || fail 'not for both kinds of Mac'
    types=$(plutil -extract CFBundleDocumentTypes raw "$app/Contents/Info.plist")
    for ((type = 0; type < types; type++)); do
      icon=$(plutil -extract "CFBundleDocumentTypes.$type.CFBundleTypeIconFile" raw "$app/Contents/Info.plist") &&
        [ -s "$app/Contents/Resources/$icon.icns" ] || fail 'no icon for the files it opens'
    done
    # Developer tools teach a Mac what Markdown is, and test machines have them. Without them only
    # the app does.
    grep -q net.daringfireball.markdown <<<"$(plutil -extract UTImportedTypeDeclarations xml1 -o - "$app/Contents/Info.plist")" ||
      fail 'the app does not say what a Markdown file is'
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

    say 'Its own uninstall'
    ditto_from_image() {
      hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/volume" "$new/markyn-$version-macos.dmg"
      ditto "$work/volume/Markyn.app" "$app"
      hdiutil detach -quiet "$work/volume"
    }
    library="$HOME/Library"
    kept=("$library/Application Support/Markyn" "$library/Caches/com.tyldra.markyn"
      "$library/WebKit/com.tyldra.markyn" "$library/Preferences/com.tyldra.markyn.plist")
    pin() {
      defaults write com.apple.dock persistent-apps -array-add \
        '<dict><key>tile-data</key><dict><key>bundle-identifier</key><string>com.tyldra.markyn</string></dict><key>tile-type</key><string>file-tile</string></dict>'
      in_dock || fail 'the test could not put the app in the Dock'
    }
    in_dock() { grep -q '<string>com.tyldra.markyn</string>' <<<"$(defaults export com.apple.dock -)"; }
    not_in_dock() { ! in_dock; }
    ditto_from_image
    pin
    if "$program" --uninstall; then fail 'it removes without being told --yes'; fi
    [ -d "$app" ] || fail 'listing what goes removed the app'
    "$program" --uninstall --yes
    wait_for 5 'the app to be gone' gone "$app"
    wait_for 30 'what it added to be gone' all_gone "${kept[@]}"
    wait_for 30 'the Dock to forget it' not_in_dock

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
    pin
    brew uninstall --cask --zap markyn-e2e/cask/markyn
    wait_for 20 'the app to be gone' gone "$app"
    wait_for 5 'the settings to be gone' gone "$HOME/Library/Application Support/Markyn"
    wait_for 5 'the Dock to forget it' not_in_dock

    say 'Its own uninstall of what Homebrew installed'
    brew install --cask markyn-e2e/cask/markyn
    pin
    "$program" --uninstall --yes
    wait_for 90 'Homebrew to remove the app' gone "$app"
    wait_for 60 "Homebrew's record to be gone" gone "$(brew --prefix)/Caskroom/markyn"
    wait_for 30 'what it added to be gone' all_gone "${kept[@]}"
    wait_for 30 'the Dock to forget it' not_in_dock
    ;;
  Linux)
    say 'The AppImage'
    cp "$new/markyn-$version-linux-$(uname -m).AppImage" "$program"
    chmod +x "$program"
    (cd "$work" && "$program" --appimage-extract 'usr/lib/Markyn/*' >/dev/null)
    has_licenses "$work/squashfs-root/usr/lib/Markyn"
    "$program" "$page" >"$work/app.log" 2>&1 &
    wait_for 60 'the app to open' running
    sleep 12
    running || fail 'the app did not stay open'
    picture appimage
    stop
    sleep 2

    say 'Its own uninstall'
    config="${XDG_CONFIG_HOME:-$HOME/.config}"
    mkdir -p "$config"
    printf '[Default Applications]\ntext/markdown=Markyn.desktop\ntext/html=other.desktop\n' >"$config/mimeapps.list"
    "$program" --uninstall --yes
    wait_for 5 'the app to be gone' gone "$program"
    wait_for 30 'what it added to be gone' all_gone "$config/Markyn" \
      "$HOME/.local/share/com.tyldra.markyn" "$HOME/.cache/com.tyldra.markyn"
    if grep -q Markyn "$config/mimeapps.list"; then fail 'it is still a default app'; fi
    grep -q other.desktop "$config/mimeapps.list" || fail 'another default app went too'
    ;;
  *)
    say 'The installer'
    MSYS_NO_PATHCONV=1 "$new/markyn-$version-windows-x86_64-setup.exe" /S
    wait_for 60 'the app to be installed' is_version
    has_licenses "$folder"
    "$program" "$page" &
    wait_for 30 'the app to open' running
    sleep 12
    picture installer
    stop
    sleep 2
    MSYS_NO_PATHCONV=1 "$folder/uninstall.exe" /S
    wait_for 60 'the program to be gone' gone "$program"

    say 'Its own uninstall'
    MSYS_NO_PATHCONV=1 "$new/markyn-$version-windows-x86_64-setup.exe" /S
    wait_for 60 'the app to be installed again' is_version
    # A key that is not there makes PowerShell exit with 1.
    registered() {
      powershell -NoProfile -Command "
        Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
          Where-Object DisplayName -eq 'Markyn' | ForEach-Object PSPath
        Get-ChildItem 'HKCU:\Software\Tyldra' -ErrorAction SilentlyContinue | ForEach-Object Name
        exit 0" | tr -d '\r'
    }
    [ -n "$(registered)" ] || fail 'the test cannot find the app in the registry'
    roaming=$(cygpath "$APPDATA")
    pins="$roaming/Microsoft/Internet Explorer/Quick Launch/User Pinned/TaskBar"
    mkdir -p "$pins"
    powershell -NoProfile -Command "
      \$pin = (New-Object -ComObject WScript.Shell).CreateShortcut('$(cygpath -w "$pins")\Markyn.lnk')
      \$pin.TargetPath = '$(cygpath -w "$program")'
      \$pin.Save()"
    [ -f "$pins/Markyn.lnk" ] || fail 'the test could not pin the app'
    [ -f "$roaming/Microsoft/Windows/Start Menu/Programs/Markyn.lnk" ] || fail 'the app is not in the Start menu'
    "$program" --uninstall --yes
    wait_for 90 'everything to be gone' all_gone "$folder" "$roaming/Markyn" "$pins/Markyn.lnk" \
      "$(cygpath "$LOCALAPPDATA")/com.tyldra.markyn" "$roaming/Microsoft/Windows/Start Menu/Programs/Markyn.lnk"
    left=$(registered)
    [ -z "$left" ] || fail "left in the registry: $left"
    ;;
esac
printf '\nEverything people download works.\n'
