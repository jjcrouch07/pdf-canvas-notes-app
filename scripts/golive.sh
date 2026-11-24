#!/usr/bin/env bash
# Go live: verify dev, merge dev -> main, build from main, install, tag, record, push.
#
# Usage: scripts/golive.sh          full release
#        scripts/golive.sh --check  preconditions and tests only, changes nothing
#
# Safe to re-run: if the merge already happened it is skipped and the build restarts.
set -euo pipefail

APP_NAME="PDF Notes.app"
INSTALL_DIR="$HOME/Applications"
RECORD="$HOME/.pdf-notes-release"

die() { echo "golive: $*" >&2; exit 1; }
say() { echo "golive: $*"; }

wt_for_branch() {
  git worktree list --porcelain |
    awk -v b="refs/heads/$1" '/^worktree /{p=substr($0,10)} $0=="branch " b {print p}'
}

MAIN=$(wt_for_branch main)
DEV=$(wt_for_branch dev)
[ -n "$MAIN" ] || die "no checkout has main"
[ -n "$DEV" ] || die "no checkout has dev"

for dir in "$MAIN" "$DEV"; do
  [ -z "$(git -C "$dir" status --porcelain)" ] || die "$dir has uncommitted changes"
done

HAS_REMOTE=0
if git -C "$MAIN" remote | grep -qx origin; then
  HAS_REMOTE=1
  git -C "$MAIN" fetch origin --tags --quiet
  for b in main dev; do
    if git -C "$MAIN" rev-parse --verify --quiet "origin/$b" >/dev/null; then
      [ "$(git -C "$MAIN" rev-list --count "$b..origin/$b")" = 0 ] ||
        die "$b is behind origin/$b; git pull --ff-only first"
    fi
  done
fi

say "testing dev in $DEV"
(cd "$DEV" && npm test && npm run typecheck)

if [ "${1:-}" = "--check" ]; then
  say "check passed; nothing changed"
  exit 0
fi

TAG="v$(date +%Y.%m.%d)"
n=2
BASE_TAG=$TAG
while git -C "$MAIN" rev-parse --verify --quiet "refs/tags/$TAG" >/dev/null; do
  TAG="$BASE_TAG-$n"
  n=$((n + 1))
done

if git -C "$MAIN" merge-base --is-ancestor dev main; then
  say "main already contains dev; skipping merge"
else
  git -C "$MAIN" merge --no-ff dev -m "Merge dev: release $TAG"
fi
COMMIT=$(git -C "$MAIN" rev-parse HEAD)

say "building from main at ${COMMIT:0:7}"
cd "$MAIN"
[ -d node_modules ] || npm ci
npm run tauri build -- --bundles app

BUILT="$MAIN/src-tauri/target/release/bundle/macos/$APP_NAME"
[ -d "$BUILT" ] || die "build produced no $APP_NAME"

if pgrep -f "$INSTALL_DIR/$APP_NAME/Contents/MacOS" >/dev/null; then
  die "$APP_NAME is running; quit it and re-run (merge and build are already done)"
fi
mkdir -p "$INSTALL_DIR"
rm -rf "${INSTALL_DIR:?}/$APP_NAME"
ditto "$BUILT" "$INSTALL_DIR/$APP_NAME"

BIN=$(find "$INSTALL_DIR/$APP_NAME/Contents/MacOS" -type f | head -1)
git -C "$MAIN" tag "$TAG"
{
  echo "REL_TAG=$TAG"
  echo "REL_COMMIT=$COMMIT"
  echo "REL_BIN_SHA=$(shasum -a 256 "$BIN" | cut -d' ' -f1)"
  echo "REL_DATE=$(date +%Y-%m-%dT%H:%M:%S%z)"
} >"$RECORD"

if [ "$HAS_REMOTE" = 1 ]; then
  git -C "$MAIN" push origin main dev "$TAG"
else
  say "no origin remote; not pushed"
fi

say "live: $TAG at ${COMMIT:0:7}, installed to $INSTALL_DIR/$APP_NAME"
