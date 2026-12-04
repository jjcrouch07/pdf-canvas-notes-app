#!/usr/bin/env bash
# Publish a GitHub Release for the last go-live: zip the app built from main, checksum it, attach both.
#
# Usage: scripts/publish-release.sh --dry-run   build the zip and notes locally, publish nothing
#        scripts/publish-release.sh             create the GitHub Release (public, outward-facing)
#
# Run only after `npm run golive`, and only when the maintainer says so.
set -euo pipefail

APP_NAME="PDF Notes.app"
RECORD="$HOME/.pdf-notes-release"
OUT="${TMPDIR:-/tmp}/pdf-notes-release"

die() { echo "release: $*" >&2; exit 1; }
say() { echo "release: $*"; }

DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

MAIN=$(git worktree list --porcelain |
  awk '/^worktree /{p=substr($0,10)} $0=="branch refs/heads/main" {print p}')
[ -n "$MAIN" ] || die "no checkout has main"
[ -z "$(git -C "$MAIN" status --porcelain)" ] || die "main has uncommitted changes"
[ -f "$RECORD" ] || die "no go-live record at $RECORD; run npm run golive first"

# shellcheck disable=SC1090
. "$RECORD"
HEAD_COMMIT=$(git -C "$MAIN" rev-parse HEAD)
[ "$REL_COMMIT" = "$HEAD_COMMIT" ] || die "main moved since $REL_TAG; run npm run golive again"
[ "$(git -C "$MAIN" rev-list -n1 "$REL_TAG")" = "$HEAD_COMMIT" ] || die "$REL_TAG does not point at main"
git -C "$MAIN" fetch origin --tags --quiet
git -C "$MAIN" rev-parse --verify --quiet "origin/main" >/dev/null &&
  [ "$(git -C "$MAIN" rev-list --count "origin/main..main")" = 0 ] ||
  die "main is not pushed to origin"

BUILT="$MAIN/src-tauri/target/release/bundle/macos/$APP_NAME"
[ -d "$BUILT" ] || die "no built app at $BUILT; run npm run golive"
BIN=$(find "$BUILT/Contents/MacOS" -type f | head -1)
[ "$(shasum -a 256 "$BIN" | cut -d' ' -f1)" = "$REL_BIN_SHA" ] || die "built app is not the go-live build"

ARCH=$(uname -m)
case "$ARCH" in arm64) LABEL="apple-silicon" ;; x86_64) LABEL="intel" ;; *) LABEL="$ARCH" ;; esac
ZIP="PDF-Notes-$REL_TAG-macos-$LABEL.zip"

rm -rf "$OUT"
mkdir -p "$OUT"
ditto -c -k --keepParent "$BUILT" "$OUT/$ZIP"
(cd "$OUT" && shasum -a 256 "$ZIP" >"$ZIP.sha256")

# Notes: the CHANGELOG section for this tag, else a pointer to the changelog.
awk -v t="[$REL_TAG]" '
  /^## \[/ { on = (index($0, t) > 0); next }
  on && !/^\[/ { print }
' "$MAIN/CHANGELOG.md" >"$OUT/notes.md" 2>/dev/null || : >"$OUT/notes.md"
if [ ! -s "$OUT/notes.md" ]; then
  echo "See CHANGELOG.md for changes." >"$OUT/notes.md"
fi
cat >>"$OUT/notes.md" <<EOF

---
**Install:** unzip, drag \`PDF Notes.app\` to Applications, then right-click it and choose Open the first time.
The app is not code-signed, so macOS asks for that confirmation once. Built for $LABEL Macs.
Verify the download: \`shasum -a 256 -c $ZIP.sha256\`.
EOF

say "built $OUT/$ZIP ($(du -h "$OUT/$ZIP" | cut -f1))"
cat "$OUT/$ZIP.sha256"

if [ "$DRY" = 1 ]; then
  say "dry run; nothing published. Notes:"
  cat "$OUT/notes.md"
  exit 0
fi

gh release create "$REL_TAG" "$OUT/$ZIP" "$OUT/$ZIP.sha256" \
  --verify-tag --title "PDF Notes $REL_TAG" --notes-file "$OUT/notes.md"
say "published $REL_TAG"
