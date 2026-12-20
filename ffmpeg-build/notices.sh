#!/usr/bin/env bash
# Writes dist/THIRD_PARTY_NOTICES.txt: every component compiled into the
# release binaries, its version and license, and the full license text taken
# from the pinned source itself. Apps that ship these binaries ship this file.
#
#   ffmpeg-build/notices.sh            # needs the Android NDK (for cpufeatures)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
source "$HERE/lib/toolchain.sh"
source "$ROOT/scripts/env.sh"

DIST="${RNFF_DIST_DIR:-$ROOT/dist}"
mkdir -p "$DIST"
out="$DIST/THIRD_PARTY_NOTICES.txt"

fetch_ffmpeg
fetch_tarball "dav1d-$DAV1D_VERSION" "$DAV1D_URL" "$DAV1D_SHA256"
fetch_tarball "lame-$LAME_VERSION" "$LAME_URL" "$LAME_SHA256"
fetch_tarball "opus-$OPUS_VERSION" "$OPUS_URL" "$OPUS_SHA256"
fetch_tarball "libwebp-$WEBP_VERSION" "$WEBP_URL" "$WEBP_SHA256"
cpufeatures="$ANDROID_HOME/ndk/$ANDROID_NDK_VERSION/sources/android/cpufeatures/cpu-features.c"
[ -f "$cpufeatures" ] || die "$cpufeatures not found (install NDK $ANDROID_NDK_VERSION)"

# libwebp's Android build compiles the NDK's cpufeatures helper, but it is
# linked in only where NEON support must be detected at run time (armeabi-v7a
# built without NEON). List it exactly when a shipped library contains it,
# read from the symbol tables build-android.sh keeps in prebuilt/symbols.
android_toolchain_init
cpufeatures_abis=""
for abi in $ANDROID_ABIS; do
  found=0
  for lib in avutil swresample swscale avcodec avformat avfilter; do
    so="$ROOT/prebuilt/symbols/android/$abi/lib$lib$BUILD_SUFFIX.so"
    [ -f "$so" ] || die "$so not found (run build-android.sh for every ABI first)"
    if "$TC/bin/llvm-nm" "$so" | grep ' android_getCpu' >/dev/null; then found=1; fi
  done
  if [ "$found" = 1 ]; then cpufeatures_abis="$cpufeatures_abis $abi"; fi
done

rule() { printf '%s\n' "========================================================================"; }
section() {  # <title> <license> <source> [binaries]
  printf '\n\n'; rule
  printf '%s\n' "$1" "License: $2" "Source: $3"
  if [ -n "${4:-}" ]; then printf '%s\n' "Included in: $4"; fi
  rule; printf '\n'
}
file_text() {  # <file> [<file>...]
  local f
  for f in "$@"; do
    [ -f "$f" ] || die "license file $f not found"
    cat "$f"
    printf '\n'
  done
}

{
  cat <<EOF
react-native-ffmpeg-classic: third-party notices
FFmpeg $FFMPEG_TAG build, variant "$VARIANT"

The FFmpeg libraries in this release (libavutil, libswresample, libswscale,
libavcodec, libavformat, libavfilter and the modified libfftools) are built
under the GNU Lesser General Public License, version 2.1 or later, with no
GPL, nonfree or version 3 parts. The libraries below are compiled into them.
Their exact sources, the build scripts and every configure line are published
with each release as ffmpeg-source-<release>.tar.xz.
The embedding changes to fftools are in ffmpeg-build/patches/fftools.
They add session reset, logging, progress and cancellation and remove signal handlers.

Suggested credit for an app's About or Licenses screen:
  This software uses libraries from the FFmpeg project under the LGPLv2.1.
  https://ffmpeg.org/
EOF

  section "FFmpeg $FFMPEG_TAG (commit $FFMPEG_COMMIT)" \
    "GNU Lesser General Public License, version 2.1 or later" \
    "https://github.com/FFmpeg/FFmpeg/tree/$FFMPEG_TAG"
  file_text "$SRC/LICENSE.md" "$SRC/COPYING.LGPLv2.1"

  section "dav1d $DAV1D_VERSION" "BSD 2-Clause" "$DAV1D_URL" "libavcodec"
  file_text "$WORK/src/dav1d-$DAV1D_VERSION/COPYING"

  section "LAME $LAME_VERSION" \
    "GNU Library General Public License, version 2 or later" "$LAME_URL" "libavcodec"
  file_text "$WORK/src/lame-$LAME_VERSION/LICENSE" "$WORK/src/lame-$LAME_VERSION/COPYING"

  section "Opus $OPUS_VERSION" "BSD 3-Clause" "$OPUS_URL" "libavcodec"
  file_text "$WORK/src/opus-$OPUS_VERSION/COPYING"

  section "libwebp $WEBP_VERSION (including libsharpyuv)" \
    "BSD 3-Clause, with an additional patent grant" "$WEBP_URL" "libavcodec"
  file_text "$WORK/src/libwebp-$WEBP_VERSION/COPYING" "$WORK/src/libwebp-$WEBP_VERSION/PATENTS"

  if [ -n "$cpufeatures_abis" ]; then
    section "Android NDK cpufeatures (NDK $ANDROID_NDK_VERSION)" "BSD 2-Clause" \
      "sources/android/cpufeatures/cpu-features.c in the Android NDK" \
      "libavcodec on Android${cpufeatures_abis} (compiled in through libwebp)"
    # The license is the file's leading comment block.
    awk 'NR == 1 && !/^\/\*/ { exit 1 } { print } /\*\// { exit }' "$cpufeatures" ||
      die "unexpected header in $cpufeatures"
  fi
} > "$out"

grep -q 'GNU LESSER GENERAL PUBLIC LICENSE' "$out" || die "$out is missing the LGPL text"
log "Wrote $out ($(wc -l < "$out" | tr -d ' ') lines)"
