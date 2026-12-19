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

# fetch_tarball <top-level-dir> <url> <sha256>
# Downloads the tarball once into $WORK/downloads, refuses it unless its
# SHA-256 matches, and unpacks it into $WORK/src/<top-level-dir>. Builds are
# out of tree, so the unpacked sources are never modified.
fetch_tarball() {
  local name="$1" url="$2" sha="$3"
  local file="$WORK/downloads/${url##*/}"
  local dest="$WORK/src/$name"
  mkdir -p "$WORK/downloads" "$WORK/src"
  if [ ! -f "$file" ] || [ "$(sha256_of "$file")" != "$sha" ]; then
    log "Downloading ${url##*/}"
    rm -f "$file"
    # A stalled connection fails and is retried instead of hanging the build.
    curl -fsSL --connect-timeout 30 --max-time 600 --retry 4 --retry-delay 5 \
      --retry-all-errors -o "$file.part" "$url"
    mv "$file.part" "$file"
  fi
  local actual
  actual="$(sha256_of "$file")"
  if [ "$actual" != "$sha" ]; then
    rm -f "$file"
    die "SHA-256 mismatch for $url: expected $sha, got $actual"
  fi
  # Unpack again whenever the stamp does not name this exact tarball.
  if [ "$(cat "$dest/.rnff-sha256" 2>/dev/null || true)" != "$sha" ]; then
    rm -rf "$dest" "$WORK/src/.unpack"
    mkdir -p "$WORK/src/.unpack"
    tar -xf "$file" -C "$WORK/src/.unpack"
    [ -d "$WORK/src/.unpack/$name" ] || die "${url##*/} does not unpack to $name/"
    mv "$WORK/src/.unpack/$name" "$dest"
    rm -rf "$WORK/src/.unpack"
    echo "$sha" > "$dest/.rnff-sha256"
  fi
}

# Unpacks the pinned meson and sets MESON to the command that runs it.
fetch_meson() {
  fetch_tarball "meson-$MESON_VERSION" "$MESON_URL" "$MESON_SHA256"
  MESON="python3 $WORK/src/meson-$MESON_VERSION/meson.py"
}

# Component flags for the selected variant (comments and blank lines dropped).
variant_flags() {
  local file="$HERE/variants/$VARIANT.flags"
  [ -f "$file" ] || die "unknown variant '$VARIANT' (no $file)"
  grep -v '^[[:space:]]*#' "$file" | grep -v '^[[:space:]]*$' || true
}

# Flags every target shares. License-relevant choices live here and nowhere else.
# The external libraries are installed in <target dir>/externals, next to the
# FFmpeg build directory; the relative path keeps the build machine's paths out
# of the configure line that FFmpeg compiles into the libraries. (dav1d, Opus
# and libwebp are found through pkg-config; LAME needs the -I/-L.)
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
--extra-cflags=-I../externals/include
--extra-ldflags=-L../externals/lib
--enable-libdav1d
--enable-libmp3lame
--enable-libopus
--enable-libwebp
EOF
}
