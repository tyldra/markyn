#!/bin/sh
# Takes an app out of the Dock's pinned and recent apps, and restarts the Dock if it was there.
#
# Usage: unpin.sh <identifier>     (built into the app by uninstall.rs, and the cask by cask.sh)
plist=$(/usr/bin/mktemp -t unpin) || exit 1
changed=0
/usr/bin/defaults export com.apple.dock "$plist"
for section in persistent-apps recent-apps; do
  count=$(/usr/bin/plutil -extract "$section" raw -o - "$plist" 2>/dev/null) || continue
  index=$((count - 1))
  while [ "$index" -ge 0 ]; do
    tile="$section.$index"
    id=$(/usr/bin/plutil -extract "$tile.tile-data.bundle-identifier" raw -o - "$plist" 2>/dev/null)
    if [ "$id" = "$1" ]; then
      /usr/bin/plutil -remove "$tile" "$plist" && changed=1
    fi
    index=$((index - 1))
  done
done
if [ "$changed" = 1 ]; then
  /usr/bin/defaults import com.apple.dock "$plist" && /usr/bin/killall Dock
fi
/bin/rm -f "$plist"
