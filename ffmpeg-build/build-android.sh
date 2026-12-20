#!/usr/bin/env bash
# Builds the external libraries and then FFmpeg's shared libraries for Android
# into <repo>/prebuilt/android/<abi>/. Runs on Linux (or macOS) with the NDK
# pinned in versions.env.
#
#   ffmpeg-build/build-android.sh                # every ABI in versions.env
#   ffmpeg-build/build-android.sh arm64-v8a x86  # just these
#   VARIANT=full ffmpeg-build/build-android.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
source "$HERE/lib/toolchain.sh"
source "$HERE/lib/externals.sh"
source "$ROOT/scripts/env.sh"

if [ "$#" -gt 0 ]; then ABIS="$*"; else ABIS="$ANDROID_ABIS"; fi
JOBS="${JOBS:-$(getconf _NPROCESSORS_ONLN)}"

android_toolchain_init
fetch_ffmpeg

for abi in $ABIS; do
  target_android "$abi"
  target_check_tools
  build_externals

  build="$T_DIR/build"
  destdir="$T_DIR/destdir"
  # FFmpeg compiles its configure line into the library (avutil_configuration()),
  # so it must not name paths on the build machine: no --prefix (install via
  # DESTDIR), tools by bare name from PATH, no --sysroot (NDK clang finds its
  # own), and the externals by relative path (common_flags).
  stage="$destdir/usr/local"
  out="$ROOT/prebuilt/android/$abi"
  log "FFmpeg $FFMPEG_TAG / $VARIANT / android $abi"
  rm -rf "$build" "$destdir" "$T_DIR/install"
  mkdir -p "$build"

  # pkg-config sees the externals and nothing from this machine.
  export PKG_CONFIG_LIBDIR="$T_DIR/externals/lib/pkgconfig"
  export PKG_CONFIG_PATH=""

  flags=()
  while IFS= read -r f; do flags+=("$f"); done < <(common_flags; variant_flags)
  # shellcheck disable=SC2086  # T_FF_FLAGS is a list of words
  (
    cd "$build"
    "$SRC/configure" \
      --target-os=android \
      --arch="$T_FF_ARCH" \
      --enable-cross-compile \
      --cc="$T_CC" \
      --cxx="$T_CXX" \
      --nm="$T_NM" \
      --ar="$T_AR" \
      --ranlib="$T_RANLIB" \
      --strip="$T_STRIP" \
      --extra-ldflags="-Wl,-z,max-page-size=16384 -Wl,--exclude-libs,ALL" \
      --build-suffix="$BUILD_SUFFIX" \
      --enable-zlib \
      --enable-jni \
      --enable-mediacodec \
      $T_FF_FLAGS \
      "${flags[@]}" \
      > configure.log 2>&1 || { tail -40 configure.log; tail -60 ffbuild/config.log; die "configure failed for $abi"; }
  )
  "$HERE/license-gate.sh" android "$build"

  make -C "$build" -j"$JOBS" > "$build/make.log" 2>&1 || { tail -60 "$build/make.log"; die "make failed for $abi"; }
  make -C "$build" install DESTDIR="$destdir" > "$build/install.log" 2>&1 || { tail -40 "$build/install.log"; die "make install failed for $abi"; }

  # Ship stripped copies. Copies that keep the symbol table (function names)
  # but not the DWARF debug info go to prebuilt/symbols, for symbolicating
  # crashes: the level Play Console calls SYMBOL_TABLE. Full DWARF is about
  # 100 MB per ABI; rebuild from the source bundle when you need it.
  T_CC="$T_CC" BUILD_SUFFIX="$BUILD_SUFFIX" "$HERE/build-tools.sh" "$build" "$stage" android
  symbols="$ROOT/prebuilt/symbols/android/$abi"
  rm -rf "$out" "$symbols"
  mkdir -p "$out/lib" "$symbols"
  cp -R "$stage/include" "$out/include"
  for so in "$stage"/lib/lib*"$BUILD_SUFFIX".so; do
    "$TC/bin/llvm-strip" --strip-unneeded -o "$out/lib/$(basename "$so")" "$so"
    "$TC/bin/llvm-strip" --strip-debug -o "$symbols/$(basename "$so")" "$so"
  done
  cp "$build/config.h" "$out/config.h.txt"   # provenance: exact configure line and license

  for so in "$out"/lib/*.so; do
    for p in "$ROOT" "$HOME" "$ANDROID_HOME"; do
      if LC_ALL=C grep -aqF "$p" "$so"; then die "$(basename "$so") contains the build-machine path $p"; fi
    done
  done
  "$HERE/license-gate.sh" android "$build" "$out"/lib/*.so
  "$HERE/check-android-elf.sh" "$TC" "$out"/lib/*.so
done

log "Done: $ROOT/prebuilt/android"
