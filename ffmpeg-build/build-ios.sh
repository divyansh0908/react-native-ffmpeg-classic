#!/usr/bin/env bash
# Builds FFmpeg dylibs for iOS slices into ffmpeg-build/.work/ios/<slice>/install.
# macOS + Xcode only. Then run package-xcframeworks.sh.
#
#   ffmpeg-build/build-ios.sh                    # every slice in versions.env
#   ffmpeg-build/build-ios.sh ios-arm64          # just this one
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"

[ "$(uname -s)" = Darwin ] || die "iOS builds need macOS and Xcode (see PLAN.md section 2)"
command -v xcrun >/dev/null || die "xcrun not found; install Xcode"

if [ "$#" -gt 0 ]; then SLICES="$*"; else SLICES="$IOS_SLICES"; fi
JOBS="${JOBS:-$(sysctl -n hw.ncpu)}"

fetch_ffmpeg

for slice in $SLICES; do
  case "$slice" in
    ios-arm64)            sdk=iphoneos;        arch=aarch64; target="arm64-apple-ios$IOS_MIN" ;;
    ios-arm64-simulator)  sdk=iphonesimulator; arch=aarch64; target="arm64-apple-ios$IOS_MIN-simulator" ;;
    ios-x86_64-simulator) sdk=iphonesimulator; arch=x86_64;  target="x86_64-apple-ios$IOS_MIN-simulator"
                          command -v nasm >/dev/null || die "x86_64 simulator needs nasm (brew install nasm)" ;;
    *) die "unknown slice $slice" ;;
  esac

  # FFmpeg compiles its configure line into the library (avutil_configuration()),
  # so it must not name any build-machine path: no --prefix (install via
  # DESTDIR), and no Xcode paths. xcrun finds clang and hands it the SDK
  # through SDKROOT, so no --sysroot either. That SDKROOT reaches only this
  # clang, not FFmpeg's host compiler (exporting SDKROOT here would).
  xcrun --sdk "$sdk" --show-sdk-path >/dev/null || die "Xcode has no $sdk SDK"
  cc="xcrun --sdk $sdk clang"
  build="$WORK/ios/$slice/build"
  destdir="$WORK/ios/$slice/destdir"
  stage="$WORK/ios/$slice/install"   # what package-xcframeworks.sh reads
  log "FFmpeg $FFMPEG_TAG / $VARIANT / $slice ($target)"
  rm -rf "$build" "$destdir" "$stage"
  mkdir -p "$build"

  export PKG_CONFIG_LIBDIR="$WORK/ios/$slice/externals/lib/pkgconfig"
  export PKG_CONFIG_PATH=""

  flags=()
  while IFS= read -r f; do flags+=("$f"); done < <(common_flags; variant_flags)
  (
    cd "$build"
    "$SRC/configure" \
      --target-os=darwin \
      --arch="$arch" \
      --enable-cross-compile \
      --cc="$cc" \
      --extra-cflags="-target $target" \
      --extra-ldflags="-target $target" \
      --install-name-dir='@rpath' \
      --enable-zlib \
      --enable-bzlib \
      --enable-iconv \
      --enable-videotoolbox \
      --enable-audiotoolbox \
      "${flags[@]}" \
      > configure.log 2>&1 || { tail -40 configure.log; tail -60 ffbuild/config.log; die "configure failed for $slice"; }
  )
  "$HERE/license-gate.sh" "$build"

  make -C "$build" -j"$JOBS" > "$build/make.log" 2>&1 || { tail -60 "$build/make.log"; die "make failed for $slice"; }
  make -C "$build" install DESTDIR="$destdir" > "$build/install.log" 2>&1 || { tail -40 "$build/install.log"; die "make install failed for $slice"; }
  mv "$destdir/usr/local" "$stage"
  cp "$build/config.h" "$stage/config.h.txt"

  "$HERE/license-gate.sh" "$build" "$stage"/lib/lib*.dylib
done

log "Done. Next: ffmpeg-build/package-xcframeworks.sh"
