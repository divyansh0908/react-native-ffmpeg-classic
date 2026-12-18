#!/usr/bin/env bash
# Builds FFmpeg shared libraries for Android into <repo>/prebuilt/android/<abi>/.
# Runs on Linux (or macOS) with the NDK pinned in versions.env.
#
#   ffmpeg-build/build-android.sh                # every ABI in versions.env
#   ffmpeg-build/build-android.sh arm64-v8a x86  # just these
#   VARIANT=phase0 ffmpeg-build/build-android.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
source "$ROOT/scripts/env.sh"

case "$(uname -s)" in
  Linux) HOST_TAG=linux-x86_64 ;;
  Darwin) HOST_TAG=darwin-x86_64 ;;  # the NDK ships universal binaries under this name
  *) die "unsupported build host $(uname -s)" ;;
esac

NDK="$ANDROID_HOME/ndk/$ANDROID_NDK_VERSION"
TC="$NDK/toolchains/llvm/prebuilt/$HOST_TAG"
[ -x "$TC/bin/clang" ] || die "NDK $ANDROID_NDK_VERSION not found at $NDK (run scripts/setup-dev-env.sh)"

if [ "$#" -gt 0 ]; then ABIS="$*"; else ABIS="$ANDROID_ABIS"; fi
# configure and make both call the NDK tools by bare name (see below).
export PATH="$TC/bin:$PATH"
JOBS="${JOBS:-$(getconf _NPROCESSORS_ONLN)}"

fetch_ffmpeg

for abi in $ABIS; do
  extra=()
  case "$abi" in
    arm64-v8a)   arch=aarch64; triple=aarch64-linux-android;     extra+=(--cpu=armv8-a) ;;
    armeabi-v7a) arch=arm;     triple=armv7a-linux-androideabi;  extra+=(--cpu=armv7-a --enable-neon) ;;
    x86_64)      arch=x86_64;  triple=x86_64-linux-android
                 command -v nasm >/dev/null || die "x86_64 needs nasm (sudo apt install nasm)" ;;
    # 32-bit x86 assembly needs text relocations, which Android refuses to load.
    x86)         arch=x86;     triple=i686-linux-android;        extra+=(--cpu=i686 --disable-asm) ;;
    *) die "unknown ABI $abi" ;;
  esac

  build="$WORK/android/$abi/build"
  destdir="$WORK/android/$abi/destdir"
  # FFmpeg compiles its configure line into the library (avutil_configuration()),
  # so it must not name paths on the build machine: no --prefix (install via
  # DESTDIR), tools by bare name from PATH, and no --sysroot (NDK clang finds
  # its own).
  stage="$destdir/usr/local"
  out="$ROOT/prebuilt/android/$abi"
  log "FFmpeg $FFMPEG_TAG / $VARIANT / android $abi"
  rm -rf "$build" "$destdir" "$WORK/android/$abi/install"
  mkdir -p "$build"

  # Never let pkg-config find host libraries. Phase 1 points this at the
  # externals' own prefix.
  export PKG_CONFIG_LIBDIR="$WORK/android/$abi/externals/lib/pkgconfig"
  export PKG_CONFIG_PATH=""

  mapfile -t flags < <(common_flags; variant_flags)
  (
    cd "$build"
    "$SRC/configure" \
      --target-os=android \
      --arch="$arch" \
      --enable-cross-compile \
      --cc="${triple}${ANDROID_API}-clang" \
      --cxx="${triple}${ANDROID_API}-clang++" \
      --nm=llvm-nm \
      --ar=llvm-ar \
      --ranlib=llvm-ranlib \
      --strip=llvm-strip \
      --pkg-config=pkg-config \
      --pkg-config-flags=--static \
      --extra-ldflags="-Wl,-z,max-page-size=16384" \
      --build-suffix="$BUILD_SUFFIX" \
      --enable-zlib \
      --enable-jni \
      --enable-mediacodec \
      "${extra[@]}" \
      "${flags[@]}" \
      > configure.log 2>&1 || { tail -40 configure.log; tail -60 ffbuild/config.log; die "configure failed for $abi"; }
  )
  "$HERE/license-gate.sh" "$build"

  make -C "$build" -j"$JOBS" > "$build/make.log" 2>&1 || { tail -60 "$build/make.log"; die "make failed for $abi"; }
  make -C "$build" install DESTDIR="$destdir" > "$build/install.log" 2>&1 || { tail -40 "$build/install.log"; die "make install failed for $abi"; }

  # Ship stripped copies; the unstripped ones stay in $stage for symbolication.
  rm -rf "$out"
  mkdir -p "$out/lib"
  cp -R "$stage/include" "$out/include"
  for so in "$stage"/lib/lib*"$BUILD_SUFFIX".so; do
    "$TC/bin/llvm-strip" --strip-unneeded -o "$out/lib/$(basename "$so")" "$so"
  done
  cp "$build/config.h" "$out/config.h.txt"   # provenance: exact configure line and license

  for so in "$out"/lib/*.so; do
    for p in "$ROOT" "$HOME" "$ANDROID_HOME"; do
      if LC_ALL=C grep -aqF "$p" "$so"; then die "$(basename "$so") contains the build-machine path $p"; fi
    done
  done
  "$HERE/license-gate.sh" "$build" "$out"/lib/*.so
  "$HERE/check-android-elf.sh" "$TC" "$out"/lib/*.so
done

log "Done: $ROOT/prebuilt/android"
