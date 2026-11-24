#!/usr/bin/env bash
# Is the installed app current? Compares it to the last go-live and to main/dev.
# Usage: scripts/app-status.sh
set -uo pipefail

APP="$HOME/Applications/PDF Notes.app"
RECORD="$HOME/.pdf-notes-release"
REPO=$(cd "$(dirname "$0")/.." && pwd)

if [ ! -f "$RECORD" ]; then
  echo "No go-live recorded. Installed app (if any) was not built by scripts/golive.sh."
  exit 1
fi
# shellcheck disable=SC1090
. "$RECORD"

BIN=$(find "$APP/Contents/MacOS" -type f 2>/dev/null | head -1)
[ -n "$BIN" ] || { echo "Not installed: $APP"; exit 1; }

status=0
echo "Last go-live: $REL_TAG (${REL_COMMIT:0:7}) on $REL_DATE"

if [ "$(shasum -a 256 "$BIN" | cut -d' ' -f1)" = "$REL_BIN_SHA" ]; then
  echo "Installed app: matches that release"
else
  echo "Installed app: DIFFERS from that release (replaced or built another way)"
  status=1
fi

behind_main=$(git -C "$REPO" rev-list --count "$REL_COMMIT..main")
ahead_dev=$(git -C "$REPO" rev-list --count "main..dev")
[ "$behind_main" = 0 ] || { echo "main has $behind_main commits since that release"; status=1; }
[ "$ahead_dev" = 0 ] || { echo "dev has $ahead_dev commits not yet live"; status=1; }
[ "$status" = 0 ] && echo "Up to date."
exit $status
