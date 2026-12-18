# Shared helpers for the FFmpeg build scripts. Source it, don't run it.
# Expects HERE (the ffmpeg-build directory) to be set by the caller.

set -euo pipefail

ROOT="$(cd "$HERE/.." && pwd)"
WORK="${RNFF_WORK_DIR:-$HERE/.work}"
SRC="$WORK/src/ffmpeg-$FFMPEG_TAG"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

# Shallow-fetch the pinned tag and refuse to build anything else.
fetch_ffmpeg() {
  if [ ! -f "$SRC/configure" ]; then
    log "Fetching FFmpeg $FFMPEG_TAG"
    rm -rf "$SRC"
    mkdir -p "$SRC"
    git -C "$SRC" init -q
    git -C "$SRC" remote add origin "$FFMPEG_REPO"
    git -C "$SRC" fetch -q --depth 1 origin "refs/tags/$FFMPEG_TAG:refs/tags/$FFMPEG_TAG"
    git -C "$SRC" -c advice.detachedHead=false checkout -q "tags/$FFMPEG_TAG"
  fi
  local actual
  actual="$(git -C "$SRC" rev-parse 'HEAD^{commit}')"
  [ "$actual" = "$FFMPEG_COMMIT" ] ||
    die "FFmpeg $FFMPEG_TAG is at $actual, expected $FFMPEG_COMMIT"
  # Phase 2 applies ffmpeg-build/patches/ here.
  if [ -n "$(git -C "$SRC" status --porcelain)" ]; then
    die "FFmpeg source tree at $SRC has local changes; delete it and re-run"
  fi
}

# Component flags for the selected variant (comments and blank lines dropped).
variant_flags() {
  local file="$HERE/variants/$VARIANT.flags"
  [ -f "$file" ] || die "unknown variant '$VARIANT' (no $file)"
  grep -v '^[[:space:]]*#' "$file" | grep -v '^[[:space:]]*$'
}

# Flags every target shares. License-relevant choices live here and nowhere else.
common_flags() {
  cat <<EOF
--enable-shared
--disable-static
--enable-pic
--disable-programs
--disable-doc
--disable-network
--disable-stripping
--disable-autodetect
EOF
}
