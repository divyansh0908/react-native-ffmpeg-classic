#!/usr/bin/env bash
# Writes dist/ffmpeg-source-<release>.tar.xz, the complete source of a binary
# release, which the LGPL requires to be published next to the binaries
# (PLAN.md section 1.1):
#   - the exact FFmpeg source the binaries were built from,
#   - every library compiled into them, as the verified upstream tarball,
#   - the build scripts (ffmpeg-build/ and scripts/env.sh of this repository),
#   - the exact configure line of every Android ABI and iOS slice.
# Needs GNU tar (Linux). Run after package.sh has written the configure lines
# of both platforms to dist/configure-lines/.
#
#   ffmpeg-build/source-bundle.sh <release-name>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"

release="${1:?usage: source-bundle.sh <release-name>}"
case "$release" in
  *[!A-Za-z0-9._-]* | .* ) die "release name '$release' may use only letters, digits, '.', '_' and '-'" ;;
esac
tar --version 2>/dev/null | grep 'GNU tar' >/dev/null || die "needs GNU tar (run on Linux)"
DIST="${RNFF_DIST_DIR:-$ROOT/dist}"
lines="$DIST/configure-lines"

for abi in $ANDROID_ABIS; do
  [ -s "$lines/android-$abi.txt" ] || die "no configure line for android $abi in $lines (run package.sh android)"
done
for slice in $IOS_SLICES; do
  [ -s "$lines/$slice.txt" ] || die "no configure line for $slice in $lines (run package.sh ios)"
done

fetch_ffmpeg   # also checks the commit and that the tree has no local changes
fetch_tarball "dav1d-$DAV1D_VERSION" "$DAV1D_URL" "$DAV1D_SHA256"
fetch_tarball "lame-$LAME_VERSION" "$LAME_URL" "$LAME_SHA256"
fetch_tarball "opus-$OPUS_VERSION" "$OPUS_URL" "$OPUS_SHA256"
fetch_tarball "libwebp-$WEBP_VERSION" "$WEBP_URL" "$WEBP_SHA256"

name="ffmpeg-source-$release"
stage="$WORK/bundle/$name"
rm -rf "$WORK/bundle"
mkdir -p "$stage/externals" "$stage/build" "$stage/configure-lines"

log "FFmpeg $FFMPEG_TAG ($FFMPEG_COMMIT)"
git -C "$SRC" archive --format=tar --prefix="ffmpeg-$FFMPEG_TAG/" "$FFMPEG_COMMIT" | tar -x -C "$stage"

log "External library sources"
for url in "$DAV1D_URL" "$LAME_URL" "$OPUS_URL" "$WEBP_URL"; do
  cp "$WORK/downloads/${url##*/}" "$stage/externals/"
done

log "Build scripts"
# Exactly the files on disk that git tracks or would track: the build output
# in ffmpeg-build/.work is ignored.
( cd "$ROOT" && git ls-files -co --exclude-standard -- ffmpeg-build scripts/env.sh ) |
  while IFS= read -r f; do
    mkdir -p "$stage/build/$(dirname "$f")"
    cp -p "$ROOT/$f" "$stage/build/$f"
  done
[ -f "$stage/build/ffmpeg-build/versions.env" ] || die "build scripts were not copied"
if [ -n "$(cd "$ROOT" && git status --porcelain -- ffmpeg-build scripts/env.sh)" ]; then
  echo "warning: the build scripts have uncommitted changes; the bundle holds them as they are on disk" >&2
fi
commit="$(cd "$ROOT" && git rev-parse HEAD 2>/dev/null || echo unknown)"

cp "$lines"/*.txt "$stage/configure-lines/"

{
  cat <<EOF
Source code for react-native-ffmpeg-classic release $release
(build scripts from commit $commit of the react-native-ffmpeg-classic repository)

The release binaries are FFmpeg's libraries (libavutil, libswresample,
libswscale, libavcodec, libavformat, libavfilter), licensed under the GNU Lesser
General Public License version 2.1 or later, with the libraries below compiled
into them. This archive holds everything they were built from:

EOF
  printf '  %-21s  %s\n' "ffmpeg-$FFMPEG_TAG/" "FFmpeg $FFMPEG_TAG, commit $FFMPEG_COMMIT"
  cat <<EOF
                         of $FFMPEG_REPO, unmodified.
                         build-tools.sh patches private copies of fftools using
                         ffmpeg-build/patches/fftools/prepare.py.
  externals/             The upstream source tarball of each library compiled in:
EOF
  for row in "dav1d $DAV1D_VERSION|$DAV1D_URL|$DAV1D_SHA256" \
             "LAME $LAME_VERSION|$LAME_URL|$LAME_SHA256" \
             "Opus $OPUS_VERSION|$OPUS_URL|$OPUS_SHA256" \
             "libwebp $WEBP_VERSION|$WEBP_URL|$WEBP_SHA256"; do
    IFS='|' read -r what url sha <<EOF2
$row
EOF2
    printf '                           %s: %s\n                             from %s\n                             SHA-256 %s\n' \
      "$what" "${url##*/}" "$url" "$sha"
  done
  cat <<EOF
                         On Android, libwebp's build also compiles the NDK's
                         cpufeatures helper (BSD-2-Clause), from Android NDK
                         $ANDROID_NDK_VERSION: sources/android/cpufeatures/cpu-features.c.
                         It is linked in only where THIRD_PARTY_NOTICES.txt lists it.
  build/                 The scripts that built the binaries. Pinned versions and
                         checksums are in build/ffmpeg-build/versions.env.
  configure-lines/       FFmpeg's exact configure line for each Android ABI and
                         iOS slice, as compiled into the libraries (see also
                         avutil_configuration()).

To rebuild (Android NDK $ANDROID_NDK_VERSION on Linux; Xcode on macOS for iOS):
  cd build
  ffmpeg-build/build-android.sh                       # every ABI
  ffmpeg-build/build-ios.sh && ffmpeg-build/package-xcframeworks.sh
The scripts download the same sources, verify their checksums, and stop if
anything differs. To use rebuilt or modified libraries in an app, point the
environment variable RNFF_PREBUILT_DIR at a directory holding android/ and ios/
laid out like the release archives; the package then uses them instead of the
published binaries.
EOF
} > "$stage/README.txt"

out="$DIST/$name.tar.xz"
log "Compressing $out"
epoch="$(git -C "$SRC" log -1 --format=%ct "$FFMPEG_COMMIT")"
# Fixed order, owners and times, and single-threaded xz: the same inputs give
# the same bytes.
tar --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$epoch" --mode='u+rwX,go+rX,go-w' \
    --pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime \
    -cf - -C "$WORK/bundle" "$name" | xz -9 -T1 > "$out.part"
mv "$out.part" "$out"
rm -rf "$WORK/bundle"
log "Wrote $out ($(du -h "$out" | cut -f1))"
