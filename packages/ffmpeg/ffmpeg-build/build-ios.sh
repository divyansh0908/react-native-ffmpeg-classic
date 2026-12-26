#!/usr/bin/env bash
# Builds restricted FFmpeg dylibs for iOS slices into
# ffmpeg-build/.work/ios/<slice>/install. macOS + Xcode only. Then run
# package-xcframeworks.sh.
#
#   ffmpeg-build/build-ios.sh                    # every slice in versions.env
#   ffmpeg-build/build-ios.sh ios-arm64          # just this one
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
source "$HERE/lib/toolchain.sh"


[ "$(uname -s)" = Darwin ] || die "iOS builds need macOS and Xcode"
command -v xcrun >/dev/null || die "xcrun not found; install Xcode"

if [ "$#" -gt 0 ]; then SLICES="$*"; else SLICES="$IOS_SLICES"; fi
JOBS="${JOBS:-$(sysctl -n hw.ncpu)}"

fetch_ffmpeg

for slice in $SLICES; do
  target_ios "$slice"
  target_check_tools

  # FFmpeg compiles its configure line into the library (avutil_configuration()),
  # so it must not name any build-machine path: no --prefix (install via
  # DESTDIR), the compiler through xcrun (target_ios), and the externals by
  # relative path (common_flags).
  build="$T_DIR/build"
  destdir="$T_DIR/destdir"
  stage="$T_DIR/install"   # what package-xcframeworks.sh reads
  log "FFmpeg $FFMPEG_TAG / $VARIANT / $slice ($T_CFLAGS)"
  rm -rf "$build" "$destdir" "$stage"
  mkdir -p "$build"

  # Ignore all installed third-party libraries.
  export PKG_CONFIG_LIBDIR="/dev/null"
  export PKG_CONFIG_PATH=""

  flags=()
  while IFS= read -r f; do flags+=("$f"); done < <(common_flags; variant_flags)

  (
    cd "$build"
    "$SRC/configure" \
      --target-os=darwin \
      --arch="$T_FF_ARCH" \
      --enable-cross-compile \
      --cc="$T_CC" \
      --extra-cflags="$T_CFLAGS" \
      --extra-ldflags="$T_CFLAGS" \
      --install-name-dir='@rpath' \
      --enable-zlib \
      "${flags[@]}" \
      > configure.log 2>&1 || { tail -40 configure.log; tail -60 ffbuild/config.log; die "configure failed for $slice"; }
  )
  bash "$HERE/license-gate.sh" ios "$build"

  python3 "$HERE/codec-policy.py" "$build/config_components.h"
  make -C "$build" -j"$JOBS" > "$build/make.log" 2>&1 || { tail -60 "$build/make.log"; die "make failed for $slice"; }
  make -C "$build" install DESTDIR="$destdir" > "$build/install.log" 2>&1 || { tail -40 "$build/install.log"; die "make install failed for $slice"; }
  mv "$destdir/usr/local" "$stage"
  T_CC="$T_CC" T_CFLAGS="$T_CFLAGS" bash "$HERE/build-tools.sh" "$build" "$stage" ios
  cp "$build/config.h" "$stage/config.h.txt"

  bash "$HERE/license-gate.sh" ios "$build" "$stage"/lib/lib*.dylib
done

log "Done. Next: ffmpeg-build/package-xcframeworks.sh"
