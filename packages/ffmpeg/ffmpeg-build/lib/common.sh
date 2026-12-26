# Shared helpers for the FFmpeg build scripts. Source it, don't run it.
# Expects HERE (the ffmpeg-build directory) to be set by the caller.
# Runs under macOS's bash 3.2 too: no mapfile, no associative arrays, and no
# "${array[@]}" of an array that may be empty (set -u rejects it there).

set -euo pipefail

ROOT="$(cd "$HERE/.." && pwd)"
WORK="${RNFF_WORK_DIR:-$HERE/.work}"
SRC="$WORK/src/ffmpeg-$FFMPEG_TAG"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

# Shallow-fetch the pinned tag and refuse to build anything else.
fetch_ffmpeg() {
  if [ -n "${RNFF_FFMPEG_SOURCE:-}" ]; then
    SRC="$(cd "$RNFF_FFMPEG_SOURCE" && pwd)"
    [ -x "$SRC/configure" ] && [ -f "$SRC/fftools/ffmpeg.c" ] || die "invalid FFmpeg source tree"
    log "Using user-supplied FFmpeg source (pin check skipped)" >&2
    return
  fi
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
  # Apply patches to build-tree copies only.
  if [ -n "$(git -C "$SRC" status --porcelain)" ]; then
    die "FFmpeg source tree at $SRC has local changes; delete it and re-run"
  fi
}

# Component flags for the selected variant (comments and blank lines dropped).
variant_flags() {
  local file="$HERE/variants/$VARIANT.flags"
  [ -f "$file" ] || die "unknown variant '$VARIANT' (no $file)"
  grep -v '^[[:space:]]*#' "$file" | grep -v '^[[:space:]]*$' || true
}

# Flags every target shares. License-relevant choices live here and nowhere else.
common_flags() {
  cat <<EOF
--enable-shared
--disable-static
--enable-pic
--disable-programs
--disable-doc
--disable-avdevice
--disable-network
--disable-stripping
--disable-autodetect
--pkg-config=pkg-config
--pkg-config-flags=--static
EOF
}
