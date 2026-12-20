#!/usr/bin/env bash
# Packs prebuilt/<platform> into dist/<platform>-<variant>.zip, the archive a
# release publishes and android/prebuilt.cmake or the podspec downloads (for
# Android also android-<variant>-symbols.zip). Also writes each target's exact
# FFmpeg configure line to dist/configure-lines/, for source-bundle.sh.
#
#   ffmpeg-build/package.sh android    # after build-android.sh (all ABIs)
#   ffmpeg-build/package.sh ios        # after build-ios.sh + package-xcframeworks.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"

platform="${1:?usage: package.sh android|ios}"
DIST="${RNFF_DIST_DIR:-$ROOT/dist}"
mkdir -p "$DIST/configure-lines"

configure_line() {  # <config.h> <out.txt>
  [ -f "$1" ] || die "$1 not found"
  sed -n 's/^#define FFMPEG_CONFIGURATION "\(.*\)"$/\1/p' "$1" > "$2"
  [ -s "$2" ] || die "no FFMPEG_CONFIGURATION in $1"
}

case "$platform" in
  android)
    for abi in $ANDROID_ABIS; do
      d="$ROOT/prebuilt/android/$abi"
      ls "$d"/lib/libfftools"$BUILD_SUFFIX".so >/dev/null 2>&1 ||
        die "$abi is not built (run ffmpeg-build/build-android.sh); a release needs every ABI"
      configure_line "$d/config.h.txt" "$DIST/configure-lines/android-$abi.txt"
    done
    ;;
  ios)
    ls -d "$ROOT"/prebuilt/ios/libfftools.xcframework >/dev/null 2>&1 ||
      die "no XCFrameworks (run build-ios.sh and package-xcframeworks.sh)"
    for slice in $IOS_SLICES; do
      configure_line "$WORK/ios/$slice/install/config.h.txt" "$DIST/configure-lines/$slice.txt"
    done
    ;;
  *) die "usage: package.sh android|ios" ;;
esac

out="$DIST/$platform-$VARIANT.zip"
python3 "$HERE/lib/zipdir.py" "$out" "$ROOT/prebuilt" "$platform"
log "Wrote $out ($(du -h "$out" | cut -f1))"

if [ "$platform" = android ]; then
  # Unstripped libraries, <abi>/lib*.so at the top level: the layout Play
  # Console takes as native debug symbols. (iOS dSYMs are in the XCFrameworks.)
  for abi in $ANDROID_ABIS; do
    ls "$ROOT/prebuilt/symbols/android/$abi"/lib*.so >/dev/null 2>&1 ||
      die "no unstripped libraries for $abi in prebuilt/symbols/android"
  done
  sym="$DIST/android-$VARIANT-symbols.zip"
  python3 "$HERE/lib/zipdir.py" "$sym" "$ROOT/prebuilt/symbols/android" .
  log "Wrote $sym ($(du -h "$sym" | cut -f1))"
fi
